import { appError } from '@edgepong/app-core';
import { describe, expect, it } from 'vitest';
import EN from '../../../shared/i18n/en.json';
import { refusal } from './refusal';

/** The English string at a dotted key, or undefined. */
const en = (key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], EN);

describe('refusal', () => {
  it.each([
    ['UNEXPECTED', { code: 'UNEXPECTED' } as const],
    ['CONCURRENT_MODIFICATION', appError('CONCURRENT_MODIFICATION', { conflicts: [] })],
  ])('%s can succeed when tried again', (_, failure) => {
    expect(refusal(failure)).toMatchObject({ retry: true, reason: `refusal.${failure.code}` });
  });

  it.each([
    appError('MATCH_NOT_LIVE', { matchId: 'm', status: 'finished' }),
    appError('MATCH_DELETED', { matchId: 'm' }),
    appError('MATCH_NOT_FOUND', { matchId: 'm' }),
    appError('NOT_A_MEMBER', { leagueId: 'l', playerId: 'p' }),
    appError('PLAYER_NOT_FOUND', { playerId: 'p' }),
    appError('LEAGUE_NOT_FOUND', { leagueId: 'l' }),
    appError('RESULT_INVALID', { game: 0, problem: 'score' }),
    appError('CONFIRMATION_REQUIRED'),
  ])('$code is permanent, with its own message', (error) => {
    const r = refusal(error);
    expect(r).toEqual({ reason: `refusal.${error.code}`, code: error.code, retry: false });
    expect(en(`refusal.${error.code}`)).toBeTypeOf('string');
  });

  it('a rejected event is told by the scoring rule that refused it', () => {
    const r = refusal(appError('EVENT_REJECTED', { reason: 'TIMEOUT_ALREADY_TAKEN', atIndex: 0 }));
    expect(r).toEqual({
      reason: 'refusal.TIMEOUT_ALREADY_TAKEN',
      code: 'TIMEOUT_ALREADY_TAKEN',
      retry: false,
    });
  });

  it('an unknown code has no message of its own and keeps the code', () => {
    expect(refusal(appError('RULES_INVALID', { field: 'pointsPerGame' }))).toEqual({
      reason: null,
      code: 'RULES_INVALID',
      retry: false,
    });
    expect(
      refusal(appError('EVENT_REJECTED', { reason: 'MATCH_FINISHED', atIndex: 0 })),
    ).toMatchObject({ reason: null, code: 'MATCH_FINISHED' });
  });

  it('every message it names exists in the English strings', () => {
    for (const code of KNOWN_FOR_TEST) expect(en(`refusal.${code}`)).toBeTypeOf('string');
  });
});

const KNOWN_FOR_TEST = [
  'UNEXPECTED',
  'CONCURRENT_MODIFICATION',
  'TIMEOUT_NOT_ALLOWED',
  'TIMEOUT_ALREADY_TAKEN',
  'EXPEDITE_NOT_ALLOWED',
  'MATCH_SUSPENDED',
  'CARD_SEQUENCE_INVALID',
  'NOTHING_TO_UNDO',
  'WINNER_REQUIRED',
];
