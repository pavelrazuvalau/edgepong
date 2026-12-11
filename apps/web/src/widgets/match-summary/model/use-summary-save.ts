import type { AppCoreError } from '@edgepong/app-core';
import type { Result } from '@edgepong/domain';
import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SummaryInput } from '../../../entities/match';
import { useCore } from '../../../shared/api/core';
import { MOTION } from '../../../shared/ui/motion';
import { readElo } from './read-elo';
import type { SummaryFacts } from './summary-facts';
import type { SummaryFrame } from './summary-frame';
import { SAVE_MIN_MS } from './summary-sequence';

/** A save that threw instead of answering (a storage failure): shown like a refusal. */
const THROWN = 'UNEXPECTED';

/**
 * Confirm result (MT-7): the loader shows for at least one bounce and as long as `input.confirm()` runs. A refusal
 * or a throw brings the decision back with the error; a success pops the ball away (`quick`), reads the Elo change
 * (RT-3) and goes to the Elo beat, or straight to the final actions when the match is not rated or the history has
 * no entry for it.
 * `saving` stays set after a success, so a second tap never confirms twice.
 */
export function useSummarySave(
  input: SummaryInput,
  facts: SummaryFacts,
  setFrame: Dispatch<SetStateAction<SummaryFrame>>,
  reduced: boolean,
) {
  const { core, ctx } = useCore();
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const confirm = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    const patch = (p: Partial<SummaryFrame>) => setFrame((f) => ({ ...f, ...p }));
    patch({ phase: 'saving', error: null });
    const minimum = new Promise((resolve) => setTimeout(resolve, SAVE_MIN_MS));
    let saved: Result<{ matchId: string }, AppCoreError | { code: typeof THROWN }>;
    try {
      saved = await input.confirm();
    } catch (error: unknown) {
      reportError(error);
      saved = { ok: false, error: { code: THROWN } };
    }
    await minimum;
    if (!mounted.current) return;
    if (!saved.ok) {
      saving.current = false;
      patch({ phase: 'decision', error: saved.error.code });
      return;
    }
    // The ball pops away (spec §7.3 step 4) while the Elo is read; reduced motion: no pop, no wait.
    patch({ saved: true });
    const popped = reduced
      ? Promise.resolve()
      : new Promise((resolve) => setTimeout(resolve, MOTION.quick));
    if (!facts.elo) {
      await popped;
      if (mounted.current) patch({ phase: 'final' });
      return;
    }
    const at = { leagueId: input.leagueId, players: input.players, matchId: saved.value.matchId };
    const [elo] = await Promise.all([
      readElo(core, ctx, at, facts).catch((error: unknown) => {
        reportError(error);
        return null;
      }),
      popped,
    ]);
    if (!mounted.current) return;
    patch(elo === null ? { phase: 'final' } : { phase: 'elo', elo });
  }, [input, facts, core, ctx, setFrame, reduced]);

  return { confirm, saving };
}
