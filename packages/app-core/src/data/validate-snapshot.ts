import type { ExportFile } from '@edgepong/contracts';
import { err, isUuidV7, ok, type Result } from '@edgepong/domain';
import type { z } from 'zod';
import { LOCAL_PROFILE_ID } from '../players/local-profile.record.js';
import type { AppCoreError } from '../shared/app-core-error.js';
import { indexesOf } from '../shared/indexes.js';
import { RECORD_SCHEMAS, type AnyRecord } from '../shared/records.js';
import { EXPORTED_KINDS, type ValidatedSnapshot } from './exported-kinds.js';
import { importInvalid } from './import-invalid.js';
import { checkDerived } from './validate-derived.js';
import { checkReferences } from './validate-references.js';

type Kind = (typeof EXPORTED_KINDS)[number];

/** A raw record's id when it is well-formed, else undefined: a corrupt id may be any text (07 §4: ids only). */
const idOf = (raw: Readonly<Record<string, unknown>>): string | undefined => {
  const id = raw['id'];
  return typeof id === 'string' && (isUuidV7(id) || id === LOCAL_PROFILE_ID) ? id : undefined;
};

/** Step 2: every record against its record schema (the one the stores read with). */
function parseRecords(file: ExportFile): Result<ValidatedSnapshot, AppCoreError> {
  const parsed: Partial<Record<Kind, readonly AnyRecord[]>> = {};
  for (const kind of EXPORTED_KINDS) {
    const schema: z.ZodType<AnyRecord> = RECORD_SCHEMAS[kind];
    const rows: AnyRecord[] = [];
    for (const [i, raw] of file.records[kind].entries()) {
      const r = schema.safeParse(raw);
      if (!r.success) {
        const field = (r.error.issues[0]?.path ?? []).map(String);
        const path = [`records.${kind}.${i}`, ...field].join('.');
        return err(importInvalid('schema', kind, idOf(raw), path));
      }
      rows.push(r.data);
    }
    parsed[kind] = rows;
  }
  // Each kind was parsed with its own schema just above, so it holds that kind's records.
  return ok(parsed as ValidatedSnapshot);
}

/** The key of `record` in an index over plain fields (every unique index is), as one comparable string. */
const keyOf = (record: AnyRecord, keyPath: string | readonly string[]): string =>
  JSON.stringify(
    (typeof keyPath === 'string' ? [keyPath] : keyPath).map(
      (field) => (record as Readonly<Record<string, unknown>>)[field],
    ),
  );

/**
 * Step 3: ids are unique per kind, and so is every unique index key of `INDEXES` (`membership [leagueId,
 * playerId]`, `tournamentEntry [tournamentId, playerId]`, `matchEvent` `eventId` and `[matchId, seq]`); one
 * `localProfile` at most follows from its one fixed id. The second record of a clash is named.
 */
function checkUnique(snapshot: ValidatedSnapshot): AppCoreError | null {
  for (const kind of EXPORTED_KINDS) {
    const keyPaths = [
      'id',
      ...indexesOf(kind).flatMap(([, def]) => (def.unique === true ? [def.keyPath] : [])),
    ];
    for (const keyPath of keyPaths) {
      const seen = new Set<string>();
      for (const [i, record] of snapshot[kind].entries()) {
        const key = keyOf(record, keyPath);
        if (seen.has(key)) return importInvalid('unique', kind, record.id, `records.${kind}.${i}`);
        seen.add(key);
      }
    }
  }
  return null;
}

/**
 * Validates an export file before anything is written (spec 4b §6.3 steps 2–5, in order): record schemas,
 * uniqueness, references, derived consistency. The first problem is `IMPORT_INVALID { step, kind, id?, path }`;
 * else the parsed records.
 */
export function validateSnapshot(file: ExportFile): Result<ValidatedSnapshot, AppCoreError> {
  const parsed = parseRecords(file);
  if (!parsed.ok) return parsed;
  const snapshot = parsed.value;
  const problem = checkUnique(snapshot) ?? checkReferences(snapshot) ?? checkDerived(snapshot);
  return problem === null ? ok(snapshot) : err(problem);
}
