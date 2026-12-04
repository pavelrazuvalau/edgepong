import { foldMatch } from '@edgepong/domain/scoring';
import { describe, expect, it } from 'vitest';
import { StorageError } from '../shared/storage-error.js';
import { BO1, leagueWithTwo, startBo1 } from '../testing/match-fixtures.js';
import { liveState, matchReader } from './match-reader.js';

const started = { type: 'match.started', firstServer: 'A', sides: { left: 'B' } } as const;

describe('matchReader', () => {
  it('reads a match and its event log ordered by seq', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const { match, events } = await s.deps.store.read(async (tx) => ({
      match: await matchReader.get(tx, matchId),
      events: await matchReader.events(tx, matchId),
    }));
    expect(match).toMatchObject({ id: matchId, status: 'live' });
    expect(events.map((e) => [e.seq, e.event.type])).toEqual([[1, 'match.started']]);
    expect(await s.deps.store.read((tx) => matchReader.events(tx, 'nope'))).toEqual([]);
  });
});

describe('liveState', () => {
  it('folds a live log to its in-progress state', () => {
    const fold = foldMatch(BO1, [started]);
    expect(liveState({ id: 'm', rules: BO1 }, [started])).toEqual(fold.ok && fold.value);
  });

  it.each([
    ['does not fold', [started, started]],
    ['is not started', []],
    ['is over', [started, { type: 'match.abandoned', reason: 'other' } as const]],
  ])('throws STORAGE_CORRUPTED for a stored log that %s', (_n, log) => {
    expect(() => liveState({ id: 'm', rules: BO1 }, log)).toThrow(
      expect.objectContaining({
        name: 'StorageError',
        code: 'STORAGE_CORRUPTED',
        details: expect.objectContaining({ kind: 'matchEvent', id: 'm' }) as unknown,
      }) as StorageError,
    );
  });
});
