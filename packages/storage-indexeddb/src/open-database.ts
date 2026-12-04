import { StorageError } from '@edgepong/app-core';
import type { Migration } from './migrations.js';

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
 * throwing migration → `reason: 'migration-failed'` with the `version` it was upgrading to (the upgrade is
 * rolled back); anything else → `reason: 'open-failed'`.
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
    let failed: FailedMigration | undefined;
    req.onupgradeneeded = (event) => {
      failed = upgrade(req, migrations, event.oldVersion);
    };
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

/** Runs the migrations above `oldVersion`; on a throw, aborts the upgrade and returns what failed. */
function upgrade(
  req: IDBOpenDBRequest,
  migrations: readonly Migration[],
  oldVersion: number,
): FailedMigration | undefined {
  const tx = req.transaction;
  if (tx === null) throw new Error('onupgradeneeded without a versionchange transaction');
  for (const [i, migrate] of migrations.slice(oldVersion).entries()) {
    try {
      migrate(req.result, tx);
    } catch (cause) {
      tx.abort();
      return { version: oldVersion + i + 1, cause };
    }
  }
  return undefined;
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
