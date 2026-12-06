import type { ExportFile, ImportSummary } from '@edgepong/contracts';
import type { LogFields } from '../shared/logger.js';
import type { ReadTx } from '../shared/store.js';
import { EXPORTED_KINDS, type ValidatedSnapshot } from './exported-kinds.js';

export type KindCounts = ImportSummary['device']['counts'];

/** The number of records of each exported kind: what the summary and the `data.*` log lines carry. */
export const countsOf = (records: ExportFile['records'] | ValidatedSnapshot): KindCounts => ({
  player: records.player.length,
  localProfile: records.localProfile.length,
  league: records.league.length,
  membership: records.membership.length,
  match: records.match.length,
  matchEvent: records.matchEvent.length,
  tournament: records.tournament.length,
  tournamentEntry: records.tournamentEntry.length,
});

/**
 * The counts of the exported kinds on the device, read in `tx` without parsing a record: a corrupt one counts
 * too, and never blocks the import that replaces it (H1).
 */
export async function deviceCounts(tx: ReadTx): Promise<KindCounts> {
  const counts: Partial<Record<keyof KindCounts, number>> = {};
  for (const kind of EXPORTED_KINDS) counts[kind] = await tx.count(kind);
  return counts as KindCounts;
}

/** Counts as log fields: one number per kind, nothing else (07 §4). */
export const countFields = (counts: KindCounts): LogFields => ({ ...counts });

/**
 * What `data.inspectImport` and `data.import` report (spec 4b §6.2): the file's counts and `exportedAt`, the
 * device's counts (before an import), and the file's "me" (its `localProfile` player, null without one).
 */
export const summaryOf = (
  file: Pick<ExportFile, 'exportedAt'>,
  snapshot: ValidatedSnapshot,
  device: KindCounts,
): ImportSummary => ({
  file: { exportedAt: file.exportedAt, counts: countsOf(snapshot) },
  device: { counts: device },
  me: snapshot.localProfile[0]?.playerId ?? null,
});
