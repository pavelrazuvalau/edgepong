import {
  appError,
  type AppCore,
  type AppCoreError,
  type Ctx,
  type IdGenerator,
} from '@edgepong/app-core';
import type { AppendEventsOutput, MatchView, ScoreEvent } from '@edgepong/contracts';
import { err, ok, type Result, type Side } from '@edgepong/domain';
import { foldMatch, type OverState } from '@edgepong/domain/scoring';
import { planScoreEdit, wouldFinish, type ScoreEditTarget } from '../../../entities/match';
import { letStands } from './let-stands';
import type { ApplyEditError, PendingDecision, ScorerSession } from './session-types';

/** `AppendEventsInput` takes at most 100 events per call. */
const MAX_BATCH = 100;

/** A held decisive event with the id it will be sent under. */
type Held = PendingDecision & { readonly eventId: string };

/** What a session keeps between renders: the log it folds, the last view, the held event, the call queue. */
export interface SessionRefs {
  /** The events stored for the match as far as this session knows; null until the match is loaded. */
  log: ScoreEvent[] | null;
  view: MatchView | null;
  held: Held | null;
  /** This session's confirm stored the decision: a later confirm with nothing held answers `ok` again. */
  ended: boolean;
  queue: Promise<unknown>;
}

export interface SessionPort {
  readonly core: AppCore;
  readonly ctx: Ctx;
  readonly ids: IdGenerator;
  readonly matchId: string;
  readonly refs: SessionRefs;
  readonly show: {
    readonly view: (view: MatchView) => void;
    readonly pending: (pending: PendingDecision | null) => void;
    readonly error: (error: AppCoreError | null) => void;
    readonly letCalled: (called: boolean) => void;
    readonly fatal: (thrown: unknown) => void;
  };
}

type Actions = Omit<ScorerSession, 'view' | 'pending' | 'error' | 'letCalled'>;

const isOver = (state: { readonly status: string }): state is OverState =>
  state.status === 'finished' || state.status === 'abandoned';

/** The actions of `useScorerSession` over `port`; each runs after the previous one has settled. */
export function sessionActions(port: SessionPort): Actions {
  const { refs, show } = port;
  /** Runs `task` after every earlier call; a throw rejects the call and never stops the later ones. */
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = refs.queue.then(task);
    refs.queue = run.catch(() => undefined);
    return run;
  };
  /**
   * Fire-and-forget actions (point, undo, referee) have no caller to tell: a throw goes to the error boundary (or is
   * reported when no screen shows the match any more) and the call resolves. `confirm` rejects and `applyEdit`
   * answers `EditThrew` with the points stored before it; their caller (the edit form, the summary) reports and
   * shows it, so it is reported once and the caller's own failure state stays visible.
   */
  const submit = (event: ScoreEvent) =>
    enqueue(() => submitEvent(port, event)).catch((thrown: unknown) => show.fatal(thrown));
  return {
    point: (side: Side) => submit({ type: 'point.won', side }),
    undo: () => submit({ type: 'event.undone' }),
    referee: submit,
    applyEdit: (target: ScoreEditTarget) => enqueue(() => applyEdit(port, target)),
    confirm: () => enqueue(() => confirm(port)),
    backToScoring: () => {
      refs.held = null;
      show.pending(null);
    },
  };
}

const append = (
  port: SessionPort,
  events: readonly { eventId: string; event: ScoreEvent }[],
  confirmed: boolean,
) =>
  port.core.matches.appendEvents(port.ctx, {
    matchId: port.matchId,
    events,
    ...(confirmed ? { confirmation: { confirmed: true } } : {}),
  });

/** Records events the core stored: they join the log, and the view is the core's. */
function accept(
  port: SessionPort,
  events: readonly ScoreEvent[],
  output: AppendEventsOutput,
): void {
  port.refs.log = [...(port.refs.log ?? []), ...events];
  port.refs.view = output.view;
  port.show.view(output.view);
  port.show.letCalled(letStands(port.refs.log));
  port.show.error(null);
}

function hold(port: SessionPort, held: Held): void {
  port.refs.held = held;
  port.show.pending({ event: held.event, final: held.final });
}

/** Sends one event, or holds it when it would end the match (by the domain fold, or as the core says). */
async function submitEvent(port: SessionPort, event: ScoreEvent): Promise<void> {
  const { log, view, held } = port.refs;
  if (log === null || view === null || held !== null) return;
  const eventId = port.ids.next();
  const final = wouldFinish(view.rules, log, event);
  if (final !== null) return hold(port, { event, final, eventId });
  const r = await append(port, [{ eventId, event }], false);
  if (r.ok) return accept(port, [event], r.value);
  if (r.error.code === 'CONFIRMATION_REQUIRED') {
    // Safety net: the core says this event ends the match; hold it like one the session foresaw.
    const folded = foldMatch(view.rules, [...log, event]);
    if (folded.ok && isOver(folded.value))
      return hold(port, { event, final: folded.value, eventId });
    // The client fold disagrees with the core (a fold bug, or a log the session does not know): reported, nothing stored.
    const client = folded.ok ? `gives ${folded.value.status}` : `rejects it (${folded.error.code})`;
    reportError(
      new Error(
        `fold disagreement: the core requires a confirmation for ${event.type}, the client fold ${client}`,
      ),
    );
  }
  port.show.error(r.error);
}

/**
 * The edit form's target as `point.won` batches of at most 100 (`planScoreEdit`). A batch the core refuses
 * stops the edit: the batches before it stay stored (the view shows them), `error` is set and the result says how
 * many points were stored (`EditRefused`). A batch that throws stops it the same way, with the throw in the result
 * (`EditThrew`) for the caller to report.
 */
async function applyEdit(
  port: SessionPort,
  target: ScoreEditTarget,
): Promise<Result<void, ApplyEditError>> {
  const state = port.refs.view?.state;
  if (state === undefined || port.refs.log === null || port.refs.held !== null) {
    return err('not-live');
  }
  const plan = planScoreEdit(state, target);
  if (!plan.ok) return plan;
  // The plan ends no game early and leaves the match undecided, so no batch needs a confirmation.
  for (let from = 0; from < plan.value.length; from += MAX_BATCH) {
    const events = plan.value
      .slice(from, from + MAX_BATCH)
      .map((side): ScoreEvent => ({ type: 'point.won', side }));
    const batch = events.map((event) => ({ eventId: port.ids.next(), event }));
    let r: Awaited<ReturnType<typeof append>>;
    try {
      r = await append(port, batch, false);
    } catch (thrown: unknown) {
      return err({ kind: 'threw', applied: from, total: plan.value.length, thrown });
    }
    if (!r.ok) {
      port.show.error(r.error);
      return err({ kind: 'rejected', applied: from, total: plan.value.length, error: r.error });
    }
    accept(port, events, r.value);
  }
  return ok(undefined);
}

/**
 * Sends the held event with the MT-7 confirmation; a refusal keeps it held. With nothing held: `ok` when this
 * session's confirm already stored the decision (a second tap); `MATCH_NOT_LIVE` for a match that was over when it
 * was opened (this session ended nothing); else `MATCH_NOT_FINISHED` (nothing has ended the live match, or it is
 * not loaded yet: status `not-loaded`).
 */
async function confirm(port: SessionPort): Promise<Result<{ matchId: string }, AppCoreError>> {
  const { held, view, ended } = port.refs;
  const { matchId } = port;
  if (held === null) {
    if (ended) return ok({ matchId });
    if (view !== null && view.status !== 'live') {
      return err(appError('MATCH_NOT_LIVE', { matchId, status: view.status }));
    }
    return err(appError('MATCH_NOT_FINISHED', { matchId, status: view?.status ?? 'not-loaded' }));
  }
  const r = await append(port, [{ eventId: held.eventId, event: held.event }], true);
  if (!r.ok) {
    port.show.error(r.error);
    return r;
  }
  port.refs.held = null;
  port.refs.ended = true;
  accept(port, [held.event], r.value);
  port.show.pending(null);
  return ok({ matchId: port.matchId });
}
