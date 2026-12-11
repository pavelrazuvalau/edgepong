import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pause } from './pause';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const live = () => ({ instant: false, signal: new AbortController().signal });

describe('pause', () => {
  it('resolves after the time', async () => {
    const done = vi.fn();
    void pause(200, live()).then(done);
    await vi.advanceTimersByTimeAsync(199);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });

  it('resolves (never rejects) at once when aborted, and at once when instant', async () => {
    const controller = new AbortController();
    const aborted = pause(5_000, { instant: false, signal: controller.signal });
    controller.abort();
    await expect(aborted).resolves.toBeUndefined();
    await expect(pause(5_000, { instant: true, signal: live().signal })).resolves.toBeUndefined();
    await expect(
      pause(5_000, { instant: false, signal: AbortSignal.abort() }),
    ).resolves.toBeUndefined();
  });
});
