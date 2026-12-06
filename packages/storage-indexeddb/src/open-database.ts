import { StorageError } from '@edgepong/app-core';
import type { Migration, MigrationContext } from './migrations.js';

/** A migration that threw, with the version it was upgrading to. */
interface FailedMigration {
  readonly version: number;
  readonly cause: unknown;
}

/**
 * Opens database `name` at version `migrations.length`, running in `onupgradeneeded` every migration above the
 * stored version, in order (spec 4a §5.5, LM-3). The connection closes itself on `versionchange`, so another
 * tab can upgrade. Fails with `StorageError`: a newer stored version → `STORAGE_VERSION_UNSUPPORTED`;
 * `blocked` (another connection holds an older version) → `STORAGE_UNAVAILABLE` `reason: 'blocked'`; a
 * migration that throws, or whose requests fail later → `reason: 'migration-failed'` with the `version` it
 * was upgrading to and the real error as the cause (the upgrade is rolled back; see `upgrade`); anything else →
 * `reason: 'open-failed'`.
 *
 * Once `blocked` has been reported the open stays pending in the browser: if the other connection closes later,
 * the upgrade runs then. A migration that fails at that point has no caller left to tell (the promise has
 * already rejected) and is rolled back; it surfaces on the next open, which runs the same migration again.
 */
export function openDatabase(
  factory: IDBFactory,
  name: string,
  migrations: readonly Migration[],
): Promise<IDBDatabase> {
  const version = migrations.length;
  return new Promise((resolve, reject) => {
    // Once blocked, the open has been reported as failed; a late success is closed at once, a late error has
    // no one left to tell.
    let settled = false;
    const fail = (error: StorageError) => {
      settled = true;
      reject(error);
    };
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(name, version);
    } catch (cause) {
      fail(new StorageError('STORAGE_UNAVAILABLE', { reason: 'open-failed' }, { cause }));
      return;
    }
    // The first failure wins: the aborts it causes fail the pending requests too.
    let failed: FailedMigration | undefined;
    const record = (f: FailedMigration): boolean => {
      if (failed !== undefined) return false;
      failed = f;
      return true;
    };
    req.onupgradeneeded = (event) => upgrade(req, migrations, event.oldVersion, record);
    req.onblocked = () => fail(new StorageError('STORAGE_UNAVAILABLE', { reason: 'blocked' }));
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = (event) => {
      event.preventDefault();
      if (!settled) fail(openFailure(req.error, failed, version));
    };
  });
}

/**
 * Runs the migrations above `oldVersion`. A migration that throws aborts the upgrade at once; so does a throw in
 * a callback it wrapped with `guard`, reported with that migration's version. A request that fails, or an abort
 * no one reported, after the migrations returned cannot be traced to the migration that placed it: it is
 * reported with the last version reached and the request's (or the transaction's) error — a synthesized
 * `AbortError` for an abort without one. A request error the migration handled with `preventDefault` is not a
 * failure and is not recorded.
 */
function upgrade(
  req: IDBOpenDBRequest,
  migrations: readonly Migration[],
  oldVersion: number,
  record: (f: FailedMigration) => boolean,
): void {
  const tx = req.transaction;
  if (tx === null) throw new Error('onupgradeneeded without a versionchange transaction');
  let reached = oldVersion;
  tx.addEventListener('error', (event) => {
    // A request error the migration handled (`preventDefault`) does not abort the upgrade: not a failure.
    if (event.defaultPrevented) return;
    const failedRequest = event.target as IDBRequest | null;
    record({ version: reached, cause: failedRequest?.error ?? tx.error });
  });
  tx.addEventListener('abort', () => {
    // An abort without an error (e.g. `abort()` called by a callback) still gets a cause: the chain is never empty.
    const cause = tx.error ?? new DOMException('The upgrade transaction was aborted', 'AbortError');
    record({ version: reached, cause });
  });
  for (const migrate of migrations.slice(oldVersion)) {
    reached += 1;
    const version = reached;
    const ctx: MigrationContext = {
      guard:
        (fn) =>
        (...args) => {
          try {
            fn(...args);
          } catch (cause) {
            if (record({ version, cause })) tx.abort();
          }
        },
    };
    try {
      migrate(req.result, tx, ctx);
    } catch (cause) {
      record({ version, cause });
      tx.abort();
      return;
    }
  }
}

function openFailure(
  error: DOMException | null,
  failed: FailedMigration | undefined,
  version: number,
): StorageError {
  if (failed !== undefined) {
    const details = { reason: 'migration-failed', version: failed.version } as const;
    return new StorageError('STORAGE_UNAVAILABLE', details, { cause: failed.cause });
  }
  if (error?.name === 'VersionError') {
    return new StorageError(
      'STORAGE_VERSION_UNSUPPORTED',
      { supported: version },
      { cause: error },
    );
  }
  return new StorageError('STORAGE_UNAVAILABLE', { reason: 'open-failed' }, { cause: error });
}
