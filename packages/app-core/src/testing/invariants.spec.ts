import { describe, expect, it } from 'vitest';
import { StorageError } from '../shared/storage-error.js';
import type { Store } from '../shared/store.js';
import { createInMemoryStore } from './in-memory-store.js';
import { located, runInvariantSeed } from './invariants.js';

/** An in-memory store whose commit number `failAt` (1-based) throws `failure`. */
function failingStore(failAt: number, failure: Error): Store {
  const inner = createInMemoryStore();
  let commits = 0;
  return {
    read: (fn) => inner.read(fn),
    replaceAll: (records, within) => inner.replaceAll(records, within),
    commit: (changes) => {
      commits += 1;
      return commits === failAt ? Promise.reject(failure) : inner.commit(changes);
    },
  };
}

describe('invariant runner', () => {
  it('names the seed, the step and the command of an error thrown inside a step', async () => {
    const failure = new StorageError('STORAGE_UNAVAILABLE', { reason: 'request-failed' });
    // Set-up takes 15 commits (profile, 4 players, 2 leagues, 8 members): commit 20 falls in a step.
    const run = runInvariantSeed(() => Promise.resolve(failingStore(20, failure)), 7);
    const thrown = await run.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(/^seed 7, step \d+ \(\w+ in [\w-]+\)$/);
    expect((thrown as Error).cause).toBe(failure);
  });

  it('wraps an error thrown by a step or its checks with where it happened', async () => {
    const failure = new Error('boom');
    const thrown = await located('seed 1, step 2 (record in L)', () =>
      Promise.reject(failure),
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(thrown).toEqual(new Error('seed 1, step 2 (record in L)'));
    expect((thrown as Error).cause).toBe(failure);
  });

  it('rethrows a failed check unchanged: its message already says where, and vitest shows its diff', async () => {
    const thrown = await located('seed 1, step 2 (record in L)', () =>
      Promise.resolve().then(() => expect(1, 'seed 1, step 2: a check').toBe(2)),
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(thrown).toMatchObject({ name: 'AssertionError', expected: 2, actual: 1 });
    expect((thrown as Error).message).toMatch(/^seed 1, step 2: a check/);
    expect((thrown as Error).cause).toBeUndefined();
  });

  it('passes a value through', async () => {
    expect(await located('anywhere', () => Promise.resolve(3))).toBe(3);
  });
});
