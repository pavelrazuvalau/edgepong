/** One named step of an event screen. A beat that is aborted must go to its final frame and settle. */
export type Beat = {
  name: string;
  run: (ctx: { instant: boolean; signal: AbortSignal }) => Promise<void>;
};

export type Sequence = {
  /** Resolves 'skipped' if skip() was called at any time, else 'done'; rejects if a beat throws. */
  run(): Promise<'done' | 'skipped'>;
  /** Aborts the beat in flight and runs the remaining beats instantly. Harmless when repeated or when done. */
  skip(): void;
  readonly current: string | null;
};

export function createSequence(beats: readonly Beat[], opts: { instant: boolean }): Sequence {
  const controller = new AbortController();
  let skipped = false;
  let current: string | null = null;

  return {
    async run() {
      try {
        for (const beat of beats) {
          current = beat.name;
          await beat.run({ instant: opts.instant || skipped, signal: controller.signal });
        }
      } finally {
        current = null;
      }
      return skipped ? 'skipped' : 'done';
    },
    skip() {
      skipped = true;
      controller.abort();
    },
    get current() {
      return current;
    },
  };
}
