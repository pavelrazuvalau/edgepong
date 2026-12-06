import { ImportInput, type ImportSummary } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { refreshRating } from '../../rating/index.js';
import { appError } from '../../shared/app-core-error.js';
import type { Ctx } from '../../shared/ctx.js';
import type { CoreDeps } from '../../shared/deps.js';
import { logSafely } from '../../shared/dispatch.js';
import { StorageError } from '../../shared/storage-error.js';
import { checkFile } from '../check-file.js';
import { defineImport } from '../define-import.js';
import { rebuiltHistories, type RebuiltHistories } from '../histories.js';
import { countFields, countsOf, deviceCounts, summaryOf, type KindCounts } from '../summary.js';

/**
 * `data.import` (LM-5, spec 4b §6.2–§6.4): with `confirmed: true` (else `CONFIRMATION_REQUIRED`, nothing read),
 * validates the file again (the device may have changed since `inspectImport`), then replaces every record of the
 * device with the file's records plus the histories rebuilt forward, in one `Store.replaceAll`: the device's
 * counts and history versions are read inside that transaction (`within`), so a commit lands wholly before the
 * read or after the write, never in between. The device's records are counted, not parsed, and an unreadable
 * history row restarts at the clock (`warn data.import.history_unreadable { kind, id }`): a corrupt device never
 * blocks the import that replaces it. The device takes the file's identity ("me" is its profile), and nothing of
 * the device's data — a live match being scored included — survives. Then `rating.refresh({ full: true })` per
 * league of the file, outside that transaction. Returns the summary (device counts as they were before). Logs
 * `data.imported` with counts only.
 */
export const importData = defineImport<ImportInput, ImportSummary>(
  'data.import',
  ImportInput,
  async (deps, ctx, input) => {
    if (input.confirmed !== true) return err(appError('CONFIRMATION_REQUIRED'));
    const checked = checkFile(input.file);
    if (!checked.ok) return checked;
    const { file, snapshot } = checked.value;
    const now = deps.clock.now();
    let device: { counts: KindCounts; histories: RebuiltHistories } | undefined;
    await deps.store.replaceAll(snapshot, async (tx) => {
      device = {
        counts: await deviceCounts(tx),
        histories: await rebuiltHistories(tx, snapshot, now),
      };
      return device.histories.records;
    });
    // `replaceAll` resolves only after running `within` once (the Store contract).
    if (device === undefined) throw new Error('data.import: replaceAll did not run within');
    for (const row of device.histories.unreadable) {
      logSafely(
        (l) => l.warn('data.import.history_unreadable', { kind: row.kind, id: row.id }),
        deps,
      );
    }
    for (const league of snapshot.league) await refreshImported(deps, ctx, league.id);
    logSafely((l) => l.info('data.imported', countFields(countsOf(snapshot))), deps);
    return ok(summaryOf(file, snapshot, device.counts));
  },
);

/**
 * Rebuilds the rating projection of an imported league. The import has already written: a failed refresh — an
 * error value or a throw, already logged by the refresh's own dispatch — leaves the projection stale, which the
 * queries handle (`fresh: false`, spec 4a §5.3) until the next refresh. It is logged as
 * `warn data.import.refresh_failed { leagueId, errorCode }` and the import still returns its summary: failing it
 * would invite a retry of an import that is already done.
 */
async function refreshImported(deps: CoreDeps, ctx: Ctx, leagueId: string): Promise<void> {
  const errorCode = await refreshFailure(deps, ctx, leagueId);
  if (errorCode === null) return;
  logSafely((l) => l.warn('data.import.refresh_failed', { leagueId, errorCode }), deps);
}

/** The code a full refresh of `leagueId` failed with — its error value, or what its throw logs as — or null. */
async function refreshFailure(deps: CoreDeps, ctx: Ctx, leagueId: string): Promise<string | null> {
  try {
    const r = await refreshRating(deps)(ctx, { leagueId, full: true });
    return r.ok ? null : r.error.code;
  } catch (thrown) {
    return thrown instanceof StorageError ? thrown.code : 'INTERNAL_ERROR';
  }
}
