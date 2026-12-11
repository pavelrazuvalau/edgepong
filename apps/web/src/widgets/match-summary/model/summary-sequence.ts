import { MOTION, type Beat } from '../../../shared/ui/motion';

/** What a beat gets from `createSequence`. */
export type BeatCtx = Parameters<Beat['run']>[0];

/**
 * Waits `ms`, or not at all when the beat runs instantly or is aborted (a skip). It always resolves, never rejects:
 * an aborted beat goes on to its final frame (the `Beat` contract), so `run()` is not rejected by a skip.
 */
export function pause(ms: number, { instant, signal }: BeatCtx): Promise<void> {
  if (instant || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/** Mock-up timings (07/08/15): the first game after 250 ms, each next one 230 ms later. */
const FIRST_GAME_MS = MOTION.quick;
const NEXT_GAME_MS = 230;
/** A short hold before the winner's name grows, then the grow itself before the shot. */
const BEFORE_MARK_MS = MOTION.instant;
const MARK_MS = 200;
/** The underline drawn from the screen edge toward the net. */
export const UNDERLINE_MS = 320;

export type StoryActs = {
  /** Shows the first `count` game chips (the score ticks with them). */
  reveal: (count: number) => void;
  /** The winner's name grows. */
  mark: () => void;
  /** The shot over the net; resolves when it lands off the edge, or at once when instant or aborted. */
  shoot: (ctx: BeatCtx) => Promise<void>;
  /** Draws the underline under the winner (and dims the loser). */
  underline: () => void;
};

/**
 * The match story (spec §7.3 steps 1-2): one beat per game, then the winner's mark, the shot and the underline
 * (none of the three without a winner, reason `other`). Every beat is at most 900 ms and settles on its final frame.
 */
export function storyBeats(shape: { games: number; winner: boolean }, acts: StoryActs): Beat[] {
  const games: Beat[] = Array.from({ length: shape.games }, (_, i) => ({
    name: `game-${i + 1}`,
    run: async (ctx) => {
      await pause(i === 0 ? FIRST_GAME_MS : NEXT_GAME_MS, ctx);
      acts.reveal(i + 1);
    },
  }));
  if (!shape.winner) return games;
  return [
    ...games,
    {
      name: 'mark',
      run: async (ctx) => {
        await pause(BEFORE_MARK_MS, ctx);
        acts.mark();
        await pause(MARK_MS, ctx);
      },
    },
    { name: 'shot', run: (ctx) => acts.shoot(ctx) },
    {
      name: 'underline',
      run: async (ctx) => {
        acts.underline();
        await pause(UNDERLINE_MS, ctx);
      },
    },
  ];
}

/** The Δ counts to its value in this many steps (mock-up: 12 × 30 ms). */
export const ELO_STEPS = 12;
const STEP_MS = 30;
const SLIDE_MS = MOTION.move;
const SETTLE_MS = 600;

export type EloActs = {
  /** The Elo block slides up. */
  show: () => void;
  /** The Δ shown is `step / ELO_STEPS` of its value. */
  count: (step: number) => void;
  /** "1600 → 1612" fades in. */
  settle: () => void;
};

/** The Elo beat after a save (spec §7.3 step 5): slide up, count, then "from → to". */
export function eloBeats(acts: EloActs): Beat[] {
  return [
    {
      name: 'elo-in',
      run: async (ctx) => {
        acts.show();
        await pause(SLIDE_MS, ctx);
      },
    },
    {
      name: 'elo-count',
      run: async (ctx) => {
        for (let step = 1; step < ELO_STEPS; step += 1) {
          if (ctx.instant || ctx.signal.aborted) break;
          acts.count(step);
          await pause(STEP_MS, ctx);
        }
        acts.count(ELO_STEPS);
      },
    },
    {
      name: 'elo-to',
      run: async (ctx) => {
        acts.settle();
        await pause(SETTLE_MS, ctx);
      },
    },
  ];
}

/** The saving loader stays at least this long (spec §5: one bounce, so the step reads instead of flickering). */
export const SAVE_MIN_MS = MOTION.move + MOTION.quick;
