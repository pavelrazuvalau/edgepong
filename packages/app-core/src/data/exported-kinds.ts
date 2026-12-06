import { EXPORT_KINDS, type ExportKind } from '@edgepong/contracts';
import type { RecordKind, RecordMap } from '../shared/records.js';

/**
 * The kinds of an export file (spec 4b §6.1): level 0 only. The histories and the rating projection are not
 * exported: an import rebuilds them. The contracts' list, checked to name stored kinds.
 */
export const EXPORTED_KINDS = EXPORT_KINDS satisfies readonly RecordKind[];

/** The records of a file once every one has passed its record schema: what the import writes. */
export type ValidatedSnapshot = { readonly [K in ExportKind]: readonly RecordMap[K][] };
