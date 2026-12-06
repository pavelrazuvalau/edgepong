import type { ExportFile } from '@edgepong/contracts';
import { appError, type AppCoreErrorDetails } from '../shared/app-core-error.js';
import { withRecords } from './data-fixtures.js';

/** One exported record, as the file holds it. */
export type Row = Readonly<Record<string, unknown>>;

type Kind = keyof ExportFile['records'];

/** A well-formed id no record of the fixtures has. */
export const UNKNOWN_ID = '00000000-9999-7000-8000-000000000001';

/** The result of a validation that failed with `details`. */
export const invalid = (details: AppCoreErrorDetails['IMPORT_INVALID']) => ({
  ok: false,
  error: appError('IMPORT_INVALID', details),
});

export const isLiveRunning = (m: Row) => m['status'] === 'live' && m['tournament'] === null;
export const isLinked = (m: Row) => m['tournament'] !== null;

/** Ways to break the file `current()` returns (set in a `beforeAll`), one record at a time (spec files only). */
export function editsOf(current: () => ExportFile) {
  return {
    /** The `i`-th record of `kind` as exported. */
    row: (kind: Kind, i: number): Row => {
      const r = current().records[kind][i];
      if (r === undefined) throw new Error(`no ${kind} ${i}`);
      return r;
    },
    /** The file with record `i` of `kind` patched. */
    patched: (kind: Kind, i: number, patch: object): ExportFile =>
      withRecords(current(), kind, (rows) =>
        rows.map((r, j) => (j === i ? { ...r, ...patch } : r)),
      ),
    /** The index of the first record of `kind` that satisfies `test`. */
    indexOf: (kind: Kind, test: (r: Row) => boolean): number => {
      const i = current().records[kind].findIndex(test);
      if (i < 0) throw new Error(`no ${kind} for the test`);
      return i;
    },
  };
}
