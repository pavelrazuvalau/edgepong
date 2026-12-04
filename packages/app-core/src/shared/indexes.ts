import type { RecordKind, RecordMap } from './records.js';

type Field<K extends RecordKind> = keyof RecordMap[K] & string;

/**
 * A secondary index: `keyPath` is one field or several (a compound key, compared component by component);
 * `multiEntry` indexes every element of an array field; `unique` rejects a second record with the same key.
 */
export interface IndexDef {
  readonly keyPath: string | readonly string[];
  readonly unique?: boolean;
  readonly multiEntry?: boolean;
}

/** An `IndexDef` whose key path names fields of `K`. */
type IndexDefOf<K extends RecordKind> = IndexDef & {
  readonly keyPath: Field<K> | readonly Field<K>[];
};

/** The single index catalog both stores build (spec 4a §5.5). */
export const INDEXES = {
  membership: {
    byLeague: { keyPath: 'leagueId' },
    byPlayer: { keyPath: 'playerId' },
    byLeaguePlayer: { keyPath: ['leagueId', 'playerId'], unique: true },
  },
  match: {
    byLeague: { keyPath: ['leagueId', 'playedAt'] },
    byPlayer: { keyPath: 'players', multiEntry: true },
  },
  matchEvent: {
    byMatch: { keyPath: ['matchId', 'seq'], unique: true },
    byEventId: { keyPath: 'eventId', unique: true },
  },
  ratingEntry: {
    byLeague: { keyPath: 'leagueId' },
    byLeaguePlayer: { keyPath: ['leagueId', 'playerId'] },
  },
  ratingStanding: {
    byLeague: { keyPath: 'leagueId' },
  },
} as const satisfies { readonly [K in RecordKind]?: Readonly<Record<string, IndexDefOf<K>>> };

type Indexes = typeof INDEXES;

/** The index names of `K` (never for a kind without indexes). */
export type IndexName<K extends RecordKind> = K extends keyof Indexes
  ? keyof Indexes[K] & string
  : never;

export type IndexKeyPart = string | number;

/**
 * A key to look up in an index. For a single-field index: the field's value. For a compound index: the full
 * key or a prefix of it (a scalar is a one-part prefix), e.g. `leagueId` alone on `match.byLeague`.
 */
export type IndexKey = IndexKeyPart | readonly IndexKeyPart[];

/** The indexes of `kind` as `[name, definition]` pairs (none for a kind without indexes). */
export function indexesOf(kind: RecordKind): readonly (readonly [string, IndexDef])[] {
  const defs: Readonly<Record<string, IndexDef>> | undefined = (
    INDEXES as { readonly [K in RecordKind]?: Readonly<Record<string, IndexDef>> }
  )[kind];
  return defs === undefined ? [] : Object.entries(defs);
}
