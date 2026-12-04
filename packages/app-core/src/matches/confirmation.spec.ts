import type { PlayerId } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { appError } from '../shared/app-core-error.js';
import { requireConfirmation } from './confirmation.js';

const stamp = { by: '00000000-0001-7000-8000-000000000001' as PlayerId, at: 42 };
const played = { outcome: { kind: 'played', winner: 'A', games: [[11, 3]] } } as const;
const offline = { accountId: null };
const bound = { accountId: 'acc' };
const confirmed = { confirmation: { confirmed: true } } as const;

describe('requireConfirmation (MT-7)', () => {
  it('needs confirmation when either player has no account', () => {
    for (const players of [
      [offline, bound],
      [bound, offline],
      [offline, offline],
    ]) {
      expect(requireConfirmation(played, players, {}, stamp)).toEqual({
        ok: false,
        error: appError('CONFIRMATION_REQUIRED'),
      });
      expect(requireConfirmation(played, players, confirmed, stamp)).toEqual({
        ok: true,
        value: stamp,
      });
    }
  });

  it('needs none when both players have accounts, and stores a given one', () => {
    expect(requireConfirmation(played, [bound, bound], {}, stamp)).toEqual({
      ok: true,
      value: null,
    });
    expect(requireConfirmation(played, [bound, bound], confirmed, stamp)).toEqual({
      ok: true,
      value: stamp,
    });
  });

  it('needs none when there is no result to confirm (abandoned without a winner)', () => {
    expect(requireConfirmation({ outcome: null }, [offline, offline], {}, stamp)).toEqual({
      ok: true,
      value: null,
    });
    expect(requireConfirmation({ outcome: null }, [offline, offline], confirmed, stamp)).toEqual({
      ok: true,
      value: null,
    });
  });
});
