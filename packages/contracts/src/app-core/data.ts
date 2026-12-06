import { z } from 'zod';
import { plainObject } from './plain-object.js';

const epochMs = z.number().int().nonnegative();
const record = plainObject<Readonly<Record<string, unknown>>>();
const records = z.array(record).readonly();

/**
 * The exported kinds (level 0, spec 4b §6.1). The contracts do not know the record shapes: app-core validates
 * each record with its own record schema on import.
 */
export const EXPORT_KINDS = [
  'player',
  'localProfile',
  'league',
  'membership',
  'match',
  'matchEvent',
  'tournament',
  'tournamentEntry',
] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

const kindMap = <T extends z.ZodType>(value: T) =>
  z.strictObject({
    player: value,
    localProfile: value,
    league: value,
    membership: value,
    match: value,
    matchEvent: value,
    tournament: value,
    tournamentEntry: value,
  });

/**
 * The file version `ExportFile` describes: the one the core writes, and the last its file migrations reach
 * (app-core's `CURRENT_FORMAT_VERSION` is this constant). A new version changes it with the schema.
 */
export const EXPORT_FORMAT_VERSION = 1;

/** The export file (LM-5). `app` is informational; the core omits it. */
export const ExportFile = z
  .strictObject({
    format: z.literal('edgepong-export'),
    formatVersion: z.literal(EXPORT_FORMAT_VERSION),
    exportedAt: epochMs,
    app: z.strictObject({ storageVersion: z.number().int().min(1).optional() }).optional(),
    records: kindMap(records),
  })
  .readonly();
export type ExportFile = z.infer<typeof ExportFile>;

/** What every file version has in common: the migration runner reads it before the version's own schema. */
export const ExportEnvelope = z.looseObject({
  format: z.literal('edgepong-export'),
  formatVersion: z.number().int().min(1),
});
export type ExportEnvelope = z.infer<typeof ExportEnvelope>;

/**
 * `data.inspectImport` reads `file`; `data.import` also needs `confirmed: true` (it replaces the device's data):
 * anything else — left out or `false` — is its `CONFIRMATION_REQUIRED`, not a schema error.
 */
export const ImportInput = z.strictObject({
  file: z.unknown(),
  confirmed: z.boolean().optional(),
});
export type ImportInput = z.infer<typeof ImportInput>;

const counts = kindMap(z.number().int().nonnegative()).readonly();

/** `me`: the file's "me" player (the device takes this identity on import), or null when the file has none. */
export const ImportSummary = z
  .strictObject({
    file: z.strictObject({ exportedAt: epochMs, counts }).readonly(),
    device: z.strictObject({ counts }).readonly(),
    me: z.string().nullable(),
  })
  .readonly();
export type ImportSummary = z.infer<typeof ImportSummary>;
