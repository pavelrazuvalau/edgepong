import { describe, expect, it } from 'vitest';
import { FAKE_CLOCK_START, FakeClock } from './fake-clock.js';

describe('FakeClock', () => {
  it('starts at 2026-01-01T00:00:00Z by default and stands still', () => {
    const clock = new FakeClock();
    expect(clock.now()).toBe(FAKE_CLOCK_START);
    expect(new Date(clock.now()).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(clock.now()).toBe(clock.now());
  });

  it('moves only when advanced', () => {
    const clock = new FakeClock(1_000);
    clock.advance(250);
    clock.advance(0);
    expect(clock.now()).toBe(1_250);
  });

  it.each([-1, 0.5, Number.NaN])('rejects advancing by %s', (ms) => {
    const clock = new FakeClock(1_000);
    expect(() => clock.advance(ms)).toThrow(RangeError);
    expect(clock.now()).toBe(1_000);
  });
});
