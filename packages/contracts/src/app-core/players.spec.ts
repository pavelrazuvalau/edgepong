import { describe, expect, it } from 'vitest';
import { CreatePlayerInput, PlayerView, RenamePlayerInput, SetUpProfileInput } from './players.js';

const ann = { displayName: 'Ann', color: '#aabbcc', initials: 'A' };

describe('CreatePlayerInput', () => {
  it('trims the display name', () => {
    expect(CreatePlayerInput.parse({ ...ann, displayName: '  Ann ' }).displayName).toBe('Ann');
  });

  it.each([
    ['empty name', { displayName: '' }, 'displayName'],
    ['blank name', { displayName: '   ' }, 'displayName'],
    ['41-char name', { displayName: 'x'.repeat(41) }, 'displayName'],
    ['bad color', { color: 'red' }, 'color'],
    ['short color', { color: '#abc' }, 'color'],
    ['empty initials', { initials: '' }, 'initials'],
    ['4-char initials', { initials: 'ABCD' }, 'initials'],
  ])('rejects %s', (_name, patch, path) => {
    const r = CreatePlayerInput.safeParse({ ...ann, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([path]);
  });

  it('accepts 40 chars and 3 initials', () => {
    expect(
      CreatePlayerInput.safeParse({ ...ann, displayName: 'x'.repeat(40), initials: 'ABC' }).success,
    ).toBe(true);
  });

  it('SetUpProfileInput is the same schema', () => {
    expect(SetUpProfileInput).toBe(CreatePlayerInput);
  });
});

describe('RenamePlayerInput', () => {
  const playerId = '00000000-0001-7000-8000-000000000001';

  it('accepts one changed field', () => {
    expect(RenamePlayerInput.parse({ playerId, color: '#112233' })).toEqual({
      playerId,
      color: '#112233',
    });
  });

  it('rejects a rename that changes nothing', () => {
    const r = RenamePlayerInput.safeParse({ playerId });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.code).toBe('custom');
  });

  it('trims and validates the given fields', () => {
    expect(RenamePlayerInput.parse({ playerId, displayName: ' Bo ' }).displayName).toBe('Bo');
    expect(RenamePlayerInput.safeParse({ playerId, displayName: '' }).success).toBe(false);
  });
});

describe('PlayerView', () => {
  it('has the public fields and isMe', () => {
    const view = { id: 'p', ...ann, isMe: true };
    expect(PlayerView.parse(view)).toEqual(view);
  });
});
