import type { LeagueId } from './ids.js';
import type { AnyRecord, RecordKind, RecordMap } from './records.js';

/** A record as a command builds it; `ChangeSet.put` sets `version`. */
export type RecordDraft<K extends RecordKind> = Omit<RecordMap[K], 'version'>;

/** The projection kinds that are rewritten per league as a whole. */
export type ScopedKind = 'ratingEntry' | 'ratingStanding';

export interface PutChange {
  readonly op: 'put';
  readonly kind: RecordKind;
  readonly record: AnyRecord;
  /** `null`: the record must not exist yet; otherwise the stored `version` must equal it. */
  readonly expectedVersion: number | null;
}

export interface RemoveChange {
  readonly op: 'remove';
  readonly kind: RecordKind;
  readonly id: string;
  readonly expectedVersion: number;
}

export interface ReplaceScopeChange {
  readonly op: 'replaceScope';
  readonly kind: ScopedKind;
  readonly leagueId: LeagueId;
  /** Every record of `kind` in the league after the change; each has `version` 1. */
  readonly records: readonly AnyRecord[];
}

export type Change = PutChange | RemoveChange | ReplaceScopeChange;

/**
 * The writes of one command, applied by `Store.commit` in order and atomically (spec 4a §5.2). Immutable:
 * every method returns a new set.
 */
export class ChangeSet {
  static readonly empty: ChangeSet = new ChangeSet(Object.freeze([]));

  readonly changes: readonly Change[];

  private constructor(changes: readonly Change[]) {
    this.changes = changes;
  }

  /** True when the set writes nothing. */
  get isEmpty(): boolean {
    return this.changes.length === 0;
  }

  /** Writes `record` with `version` = 1 when `expectedVersion` is null, else `expectedVersion + 1`. */
  put<K extends RecordKind>(
    kind: K,
    record: RecordDraft<K>,
    expectedVersion: number | null,
  ): ChangeSet {
    if (expectedVersion !== null) assertVersion(expectedVersion);
    const version = expectedVersion === null ? 1 : expectedVersion + 1;
    return this.append({ op: 'put', kind, record: withVersion(record, version), expectedVersion });
  }

  /** Deletes the record `id`, whose stored `version` must equal `expectedVersion`. */
  remove(kind: RecordKind, id: string, expectedVersion: number): ChangeSet {
    assertVersion(expectedVersion);
    return this.append({ op: 'remove', kind, id, expectedVersion });
  }

  /** Replaces every `kind` record of `leagueId` with `records` (the rating projection of a league). */
  replaceScope<K extends ScopedKind>(
    kind: K,
    leagueId: LeagueId,
    records: readonly RecordDraft<K>[],
  ): ChangeSet {
    const foreign = records.find((r) => r.leagueId !== leagueId);
    if (foreign !== undefined) {
      throw new RangeError(
        `replaceScope(${kind}, ${leagueId}): record ${foreign.id} is of another league`,
      );
    }
    const seen = new Set<string>();
    for (const { id } of records) {
      if (seen.has(id)) {
        throw new RangeError(`replaceScope(${kind}, ${leagueId}): id ${id} repeats`);
      }
      seen.add(id);
    }
    const versioned = Object.freeze(records.map((r) => withVersion(r, 1)));
    return this.append({ op: 'replaceScope', kind, leagueId, records: versioned });
  }

  // TypeScript-private, not `#append`: with an ES private method, tsc 6.0.3 compiles `empty` to `new _a(…)`
  // before it assigns `_a = ChangeSet`, and the built package throws on load.
  private append(change: Change): ChangeSet {
    return new ChangeSet(Object.freeze([...this.changes, change]));
  }
}

function assertVersion(v: number): void {
  if (!Number.isInteger(v) || v < 1) {
    throw new RangeError(`expectedVersion must be a positive integer, got ${v}`);
  }
}

// `Omit<RecordMap[K], 'version'>` plus `version` is `RecordMap[K]`; TypeScript cannot see that for a generic K.
const withVersion = <K extends RecordKind>(draft: RecordDraft<K>, version: number): AnyRecord =>
  ({ ...draft, version }) as RecordMap[K];
