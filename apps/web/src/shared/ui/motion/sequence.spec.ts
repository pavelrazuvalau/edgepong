import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSequence, type Beat } from './sequence';

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const id = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(id);
      resolve();
    });
  });

describe('createSequence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs beats in order', async () => {
    const seen: string[] = [];
    const beats: Beat[] = ['a', 'b', 'c'].map((name) => ({
      name,
      run: async ({ signal }) => {
        seen.push(name);
        await wait(100, signal);
      },
    }));
    const seq = createSequence(beats, { instant: false });
    const done = seq.run();
    await vi.advanceTimersByTimeAsync(100);
    expect(seq.current).toBe('b');
    await vi.advanceTimersByTimeAsync(200);
    await expect(done).resolves.toBe('done');
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(seq.current).toBeNull();
  });

  it('skip jumps to the final frame', async () => {
    const calls: Array<{ name: string; instant: boolean }> = [];
    const beats: Beat[] = ['a', 'b', 'c'].map((name) => ({
      name,
      run: async ({ instant, signal }) => {
        calls.push({ name, instant });
        if (!instant) await wait(500, signal);
      },
    }));
    const seq = createSequence(beats, { instant: false });
    const done = seq.run();
    await vi.advanceTimersByTimeAsync(100);
    seq.skip();
    await expect(done).resolves.toBe('skipped');
    expect(calls).toEqual([
      { name: 'a', instant: false },
      { name: 'b', instant: true },
      { name: 'c', instant: true },
    ]);
    expect(seq.current).toBeNull();
  });

  it('skip aborts the beat in flight', async () => {
    let signalSeen: AbortSignal | undefined;
    const seq = createSequence(
      [
        {
          name: 'a',
          run: async ({ signal }) => {
            signalSeen = signal;
            await wait(500, signal);
          },
        },
      ],
      { instant: false },
    );
    const done = seq.run();
    await vi.advanceTimersByTimeAsync(10);
    expect(signalSeen?.aborted).toBe(false);
    seq.skip();
    expect(signalSeen?.aborted).toBe(true);
    await expect(done).resolves.toBe('skipped');
  });

  it('skip twice, before run and after done is harmless', async () => {
    const run = vi.fn(() => Promise.resolve());
    const seq = createSequence([{ name: 'a', run }], { instant: false });
    seq.skip();
    seq.skip();
    await expect(seq.run()).resolves.toBe('skipped');
    expect(run).toHaveBeenCalledTimes(1);

    const seq2 = createSequence([{ name: 'a', run }], { instant: false });
    await expect(seq2.run()).resolves.toBe('done');
    expect(() => {
      seq2.skip();
      seq2.skip();
    }).not.toThrow();
  });

  it('instant sequence never waits', async () => {
    const seen: boolean[] = [];
    const seq = createSequence(
      [
        { name: 'a', run: ({ instant }) => Promise.resolve(void seen.push(instant)) },
        { name: 'b', run: ({ instant }) => Promise.resolve(void seen.push(instant)) },
      ],
      { instant: true },
    );
    await expect(seq.run()).resolves.toBe('done');
    expect(seen).toEqual([true, true]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a beat that throws rejects run and later beats do not start', async () => {
    const later = vi.fn(() => Promise.resolve());
    const seq = createSequence(
      [
        { name: 'a', run: () => Promise.reject(new Error('boom')) },
        { name: 'b', run: later },
      ],
      { instant: false },
    );
    await expect(seq.run()).rejects.toThrow('boom');
    expect(later).not.toHaveBeenCalled();
    expect(seq.current).toBeNull();
  });

  it('a beat that throws while skipping still rejects', async () => {
    const seq = createSequence(
      [
        { name: 'a', run: ({ signal }) => wait(500, signal) },
        { name: 'b', run: () => Promise.reject(new Error('late boom')) },
      ],
      { instant: false },
    );
    const done = seq.run();
    const assertion = expect(done).rejects.toThrow('late boom');
    await vi.advanceTimersByTimeAsync(10);
    seq.skip();
    await assertion;
  });
});
