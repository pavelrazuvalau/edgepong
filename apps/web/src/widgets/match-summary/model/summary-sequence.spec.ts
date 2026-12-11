import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSequence } from '../../../shared/ui/motion';
import { eloBeats, ELO_STEPS, pause, storyBeats } from './summary-sequence';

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

function storyActs() {
  return {
    reveal: vi.fn<(count: number) => void>(),
    mark: vi.fn(),
    shoot: vi.fn(() => Promise.resolve()),
    underline: vi.fn(),
  };
}

describe('storyBeats', () => {
  it('reveals one game per beat, then marks the winner, shoots and underlines', async () => {
    const acts = storyActs();
    const run = createSequence(storyBeats({ games: 3, winner: true }, acts), {
      instant: false,
    }).run();
    await vi.advanceTimersByTimeAsync(250);
    expect(acts.reveal).toHaveBeenLastCalledWith(1);
    await vi.advanceTimersByTimeAsync(230);
    expect(acts.reveal).toHaveBeenLastCalledWith(2);
    await vi.advanceTimersByTimeAsync(230);
    expect(acts.reveal).toHaveBeenLastCalledWith(3);
    expect(acts.mark).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(run).resolves.toBe('done');
    expect(acts.mark).toHaveBeenCalled();
    expect(acts.shoot).toHaveBeenCalled();
    expect(acts.underline).toHaveBeenCalled();
  });

  it('a skip settles on the final frame: every game, the mark and the underline', async () => {
    const acts = storyActs();
    const seq = createSequence(storyBeats({ games: 4, winner: true }, acts), { instant: false });
    const run = seq.run();
    await vi.advanceTimersByTimeAsync(250);
    seq.skip();
    await expect(run).resolves.toBe('skipped');
    expect(acts.reveal).toHaveBeenLastCalledWith(4);
    expect(acts.mark).toHaveBeenCalled();
    expect(acts.underline).toHaveBeenCalled();
  });

  it('without a winner there is no mark, shot or underline', async () => {
    const acts = storyActs();
    await createSequence(storyBeats({ games: 1, winner: false }, acts), { instant: true }).run();
    expect(acts.reveal).toHaveBeenLastCalledWith(1);
    expect(acts.mark).not.toHaveBeenCalled();
    expect(acts.shoot).not.toHaveBeenCalled();
    expect(acts.underline).not.toHaveBeenCalled();
  });
});

describe('eloBeats', () => {
  it('shows the block, counts in steps, then settles', async () => {
    const acts = { show: vi.fn(), count: vi.fn<(step: number) => void>(), settle: vi.fn() };
    const run = createSequence(eloBeats(acts), { instant: false }).run();
    await vi.advanceTimersByTimeAsync(0);
    expect(acts.show).toHaveBeenCalled();
    expect(acts.count).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(run).resolves.toBe('done');
    expect(acts.count).toHaveBeenCalledTimes(ELO_STEPS);
    expect(acts.count).toHaveBeenLastCalledWith(ELO_STEPS);
    expect(acts.settle).toHaveBeenCalled();
  });

  it('a skip jumps the count to its last step', async () => {
    const acts = { show: vi.fn(), count: vi.fn<(step: number) => void>(), settle: vi.fn() };
    const seq = createSequence(eloBeats(acts), { instant: false });
    const run = seq.run();
    await vi.advanceTimersByTimeAsync(500);
    seq.skip();
    await run;
    expect(acts.count).toHaveBeenLastCalledWith(ELO_STEPS);
    expect(acts.settle).toHaveBeenCalled();
  });
});
