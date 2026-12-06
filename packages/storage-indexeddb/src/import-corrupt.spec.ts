import { createAppCore, type Ctx } from '@edgepong/app-core';
import {
  createInMemoryStore,
  FakeClock,
  RecordingLogger,
  SequentialIds,
} from '@edgepong/app-core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { openIndexedDbStore, type IndexedDbStore } from './index.js';

/** Writes `value` into object store `kind` of database `name`, bypassing the store. */
function rawPut(name: string, kind: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error ?? new Error('open failed'));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(kind, 'readwrite');
      tx.objectStore(kind).put(value);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => reject(tx.error ?? new Error('aborted'));
    };
  });
}

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as Ctx['actor'] };

/** An export of a source device: a profile, a league of one, from an in-memory core. */
async function sourceFile() {
  const core = createAppCore({
    store: createInMemoryStore(),
    clock: new FakeClock(),
    ids: new SequentialIds(),
    logger: new RecordingLogger(),
  });
  const me = await core.profile.setUp(BEFORE_PROFILE, {
    displayName: 'Ann',
    color: '#aa3344',
    initials: 'A',
  });
  if (!me.ok) throw new Error('profile.setUp failed');
  const ctx: Ctx = { actor: me.value.actor as Ctx['actor'] };
  const league = await core.leagues.create(ctx, { name: 'Office' });
  if (!league.ok) throw new Error('leagues.create failed');
  const file = await core.data.export(ctx, {});
  if (!file.ok) throw new Error('data.export failed');
  return { file: file.value, ctx, leagueId: league.value.id };
}

// Deterministic database names (06 §5: no randomness); every store is closed after its test.
let named = 0;
const opened: IndexedDbStore[] = [];
afterEach(() => {
  for (const store of opened.splice(0)) store.close();
});

describe('import over a corrupt IndexedDB device (H1)', () => {
  it('counts, inspects and imports over a corrupt match and history row, and replaces them', async () => {
    const name = `import-corrupt-${++named}`;
    const store = await openIndexedDbStore({ name });
    opened.push(store);
    const { file, ctx, leagueId } = await sourceFile();
    const badMatch = { id: '00000000-0099-7000-8000-000000000000', version: 1, status: 'lost' };
    await rawPut(name, 'match', badMatch);
    await rawPut(name, 'leagueHistory', { id: leagueId, version: 'seven' });
    expect(await store.read((tx) => tx.count('match'))).toBe(1);

    const clock = new FakeClock(2_000_000_000_000);
    const logger = new RecordingLogger();
    const core = createAppCore({ store, clock, ids: new SequentialIds(0x2_0000), logger });
    const inspected = await core.data.inspectImport(ctx, { file });
    expect(inspected.ok && inspected.value.device.counts.match).toBe(1);
    const imported = await core.data.import(ctx, { file, confirmed: true });
    expect(imported.ok && imported.value.device.counts.match).toBe(1);

    const after = await store.read(async (tx) => ({
      matches: await tx.all('match'),
      league: await tx.get('leagueHistory', leagueId),
    }));
    expect(after.matches).toEqual([]);
    expect(after.league?.version).toBe(clock.now());
    expect(logger.lines.filter((l) => l.level === 'warn')).toEqual([
      {
        level: 'warn',
        event: 'data.import.history_unreadable',
        fields: { kind: 'leagueHistory', id: leagueId },
      },
    ]);
  });
});
