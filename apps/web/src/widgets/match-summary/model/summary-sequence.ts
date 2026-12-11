import { MOTION, pause, type Beat, type BeatCtx } from '../../../shared/ui/motion';

/** Mock-up timings (07/08/15): the first game after 250 ms, each next one 230 ms later. */
const FIRST_GAME_MS = MOTION.quick;
const NEXT_GAME_MS = 230;
/** A short hold before the winner's name grows, then the grow itself before the shot. */
const BEFORE_MARK_MS = MOTION.instant;
const MARK_MS = 200;
/** The underline drawn from the screen edge toward the net. */
export const UNDERLINE_MS = 320;
/** Mock-up 08: the shot's arc over the net to the touch, then the ball flying off the edge (see WinnerShot). */
export const SHOT_ARC_MS = 420;
export const SHOT_FLY_MS = 260;

/** The pause before game `i` (from 0) shows: `storyBeats` waits it, `storyDurationMs` adds it up. */
const gameDelayMs = (i: number): number => (i === 0 ? FIRST_GAME_MS : NEXT_GAME_MS);
/** The winner's beats after the games, each as long as its parts: mark (hold + grow), shot (arc + fly), underline. */
const WINNER_BEATS_MS = [BEFORE_MARK_MS + MARK_MS, SHOT_ARC_MS + SHOT_FLY_MS, UNDERLINE_MS];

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
      await pause(gameDelayMs(i), ctx);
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

/**
 * How long the story of `storyBeats` runs with motion, from the summary's first frame to the decision. The catalog
 * e2e runs the page clock for exactly this long instead of waiting on real time (06 §5).
 */
export function storyDurationMs(shape: { games: number; winner: boolean }): number {
  const beats = Array.from({ length: shape.games }, (_, i) => gameDelayMs(i));
  if (shape.winner) beats.push(...WINNER_BEATS_MS);
  return beats.reduce((sum, ms) => sum + ms, 0);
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

/** How long the Elo beat of `eloBeats` runs with motion, from the block sliding in to the final actions. */
export const ELO_DURATION_MS = SLIDE_MS + (ELO_STEPS - 1) * STEP_MS + SETTLE_MS;

/** The saving loader stays at least this long (spec §5: one bounce, so the step reads instead of flickering). */
export const SAVE_MIN_MS = MOTION.move + MOTION.quick;
/** The saved ball pops away (spec §7.3 step 4) while the Elo is read. */
export const SAVE_POP_MS = MOTION.quick;
/**
 * From Confirm to the Elo block with motion, when the save and the Elo read take no time: the loader's minimum,
 * then the pop. The catalog e2e runs the page clock for exactly this long.
 */
export const SAVE_TO_ELO_MS = SAVE_MIN_MS + SAVE_POP_MS;
