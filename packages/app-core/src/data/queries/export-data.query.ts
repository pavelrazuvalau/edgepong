import { EmptyInput, type ExportFile } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { logSafely } from '../../shared/dispatch.js';
import { CURRENT_FORMAT_VERSION } from '../file-migrations.js';
import { defineQuery } from '../../shared/use-case.js';
import { countFields, countsOf } from '../summary.js';

/**
 * `data.export` (LM-5, spec 4b §6.1): every level-0 record exactly as stored, read in one snapshot, as an
 * `ExportFile`; the histories and the rating projection are left out (an import rebuilds them). `app` is left
 * out: the core does not know the store's schema version (ruling R1). Serializing and saving the file is the
 * client's job. Logs `data.exported` with counts only.
 */
export const exportData = defineQuery<EmptyInput, ExportFile>(
  'data.export',
  EmptyInput,
  async (deps) => {
    const records = await deps.store.read(async (tx) => ({
      player: await tx.all('player'),
      localProfile: await tx.all('localProfile'),
      league: await tx.all('league'),
      membership: await tx.all('membership'),
      match: await tx.all('match'),
      matchEvent: await tx.all('matchEvent'),
      tournament: await tx.all('tournament'),
      tournamentEntry: await tx.all('tournamentEntry'),
    }));
    const file: ExportFile = {
      format: 'edgepong-export',
      formatVersion: CURRENT_FORMAT_VERSION,
      exportedAt: deps.clock.now(),
      records,
    };
    logSafely((l) => l.info('data.exported', countFields(countsOf(records))), deps);
    return ok(file);
  },
);
