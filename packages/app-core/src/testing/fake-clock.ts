import type { Clock } from '../shared/clock.js';

/** 2026-01-01T00:00:00Z. */
export const FAKE_CLOCK_START = 1_767_225_600_000;

/** A `Clock` that stands still until a test advances it. */
export class FakeClock implements Clock {
  #now: number;

  constructor(start = FAKE_CLOCK_START) {
    this.#now = start;
  }

  now(): number {
    return this.#now;
  }

  /** Moves time forward by `ms` (a non-negative integer). */
  advance(ms: number): void {
    if (!Number.isInteger(ms) || ms < 0) {
      throw new RangeError(`advance(ms) takes a non-negative integer, got ${ms}`);
    }
    this.#now += ms;
  }
}
