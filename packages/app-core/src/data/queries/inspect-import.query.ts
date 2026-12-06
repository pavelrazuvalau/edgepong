import { ImportInput, type ImportSummary } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { defineQuery } from '../../shared/use-case.js';
import { checkFile } from '../check-file.js';
import { deviceCounts, summaryOf } from '../summary.js';

/**
 * `data.inspectImport` (LM-5, spec 4b §6.2): validates `file` fully (§6.3) without writing and returns what an
 * import would do — the file's counts and `exportedAt`, the device's counts, the file's "me". `confirmed` is
 * ignored. Fails with `IMPORT_INVALID` or `IMPORT_VERSION_UNSUPPORTED`.
 */
export const inspectImport = defineQuery<ImportInput, ImportSummary>(
  'data.inspectImport',
  ImportInput,
  async (deps, _ctx, input) => {
    const checked = checkFile(input.file);
    if (!checked.ok) return checked;
    const device = await deps.store.read((tx) => deviceCounts(tx));
    return ok(summaryOf(checked.value.file, checked.value.snapshot, device));
  },
);
