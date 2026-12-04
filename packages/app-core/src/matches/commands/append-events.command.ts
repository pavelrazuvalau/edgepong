import { AppendEventsInput, type AppendEventsOutput } from '@edgepong/contracts';
import { err, ok, type MatchId, type Result } from '@edgepong/domain';
import { appError, type AppCoreError, type ValidationIssue } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { EventId } from '../../shared/ids.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import type { Ctx } from '../../shared/ctx.js';
import type { ReadTx } from '../../shared/store.js';
import { finishMatch } from '../finish-match.js';
import { foldBatch, splitBatch, type FreshEvent } from '../fold-batch.js';
import { liveState, matchReader, toMatchView } from '../match-reader.js';
import { newEventRecordId } from '../new-ids.js';

type Outcome = Result<Decision<AppendEventsOutput>, AppCoreError>;

/**
 * `matches.appendEvents` (LV-1, LV-2, LV-9): appends score events to a live match, idempotent on `eventId`
 * (an id already stored for this match with the same payload is acknowledged, not applied again; with another
 * payload, or stored for another match, it is `VALIDATION_FAILED`, see `splitBatch` and `foreignIds`). Every append re-folds the stored log plus the
 * new events; the batch that ends the match sets its status and outcome in the same change set (level 1,
 * spec 4a §5.4) and must carry the MT-7 confirmation. The whole decision runs in one read snapshot.
 */
export const appendEvents = defineCommand<AppendEventsInput, AppendEventsOutput>(
  'matches.appendEvents',
  AppendEventsInput,
  (deps, ctx, input) => deps.store.read((tx) => decide(tx, deps, ctx, input)),
);

async function decide(
  tx: ReadTx,
  deps: CoreDeps,
  ctx: Ctx,
  input: AppendEventsInput,
): Promise<Outcome> {
  const match = await matchReader.get(tx, input.matchId);
  if (match === undefined) return err(appError('MATCH_NOT_FOUND', { matchId: input.matchId }));
  if (match.deletedAt !== null) return err(appError('MATCH_DELETED', { matchId: match.id }));
  const stored = await matchReader.events(tx, match.id);
  const split = splitBatch(stored, input.events);
  if (!split.ok) return split;
  const { fresh, acknowledged } = split.value;
  if (fresh.length === 0) {
    // A retried batch: everything is stored already, so nothing is written and the match stays as it is.
    const log = stored.map((e) => e.event);
    const view = toMatchView(match, match.status === 'live' ? liveState(match, log) : undefined);
    return ok({ changes: ChangeSet.empty, value: { appended: 0, acknowledged, view }, events: [] });
  }
  if (match.status !== 'live') {
    return err(appError('MATCH_NOT_LIVE', { matchId: match.id, status: match.status }));
  }
  const foreign = await foreignIds(tx, fresh);
  if (!foreign.ok) return foreign;
  const state = foldBatch(match, stored, fresh);
  if (!state.ok) return state;

  const now = deps.clock.now();
  const records = { matchId: match.id, after: stored.length, fresh, now };
  const counts = { appended: fresh.length, acknowledged };
  if (state.value.status === 'in-progress') {
    const view = toMatchView(match, state.value);
    // The match record is not written: a read check of it makes a delete that commits first conflict.
    const checked = ChangeSet.empty.expect('match', match.id, match.version);
    return ok({
      changes: appendRecords(deps, records, checked),
      value: { ...counts, view },
      events: [],
    });
  }
  // The batch that ends the match puts the match record (with its read version) in the same set.
  const finished = await finishMatch(tx, appendRecords(deps, records, ChangeSet.empty), {
    match,
    state: state.value,
    confirmation: input.confirmation,
    actor: ctx.actor,
    now,
  });
  if (!finished.ok) return finished;
  const { leagueId, id: matchId, rated } = match;
  return ok({
    changes: finished.value.changes,
    value: { ...counts, view: toMatchView(finished.value.match) },
    events: [{ type: 'MatchFinished', leagueId, matchId }],
    log: [
      {
        event: 'match.finished',
        fields: { matchId, leagueId, status: state.value.status, rated, appended: fresh.length },
      },
    ],
  });
}

/**
 * Fresh event ids already stored (they are not in this match's log, so under another match): each is
 * `VALIDATION_FAILED` at `events.<i>.eventId` with issue `duplicate` — a scorer must mint a new id; committing
 * would only clash on the unique `matchEvent.byEventId` index again and again.
 */
async function foreignIds(
  tx: ReadTx,
  fresh: readonly FreshEvent[],
): Promise<Result<void, AppCoreError>> {
  const issues: ValidationIssue[] = [];
  for (const e of fresh) {
    const [taken] = await tx.byIndex('matchEvent', 'byEventId', e.eventId);
    if (taken !== undefined) issues.push({ path: `events.${e.index}.eventId`, issue: 'duplicate' });
  }
  return issues.length > 0 ? err(appError('VALIDATION_FAILED', { issues })) : ok(undefined);
}

/** Adds to `start` the fresh events after the stored ones: `seq` continues gapless from `after + 1`. */
function appendRecords(
  deps: CoreDeps,
  batch: {
    readonly matchId: MatchId;
    readonly after: number;
    readonly fresh: readonly FreshEvent[];
    readonly now: number;
  },
  start: ChangeSet,
): ChangeSet {
  const { matchId, after, fresh, now } = batch;
  return fresh.reduce(
    (changes, e, i) =>
      changes.put(
        'matchEvent',
        {
          id: newEventRecordId(deps),
          matchId,
          seq: after + i + 1,
          // `AppendEventsInput` admits only lower-case UUID v7 ids: the `EventId` shape.
          eventId: e.eventId as EventId,
          event: e.event,
          recordedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        null,
      ),
    start,
  );
}
