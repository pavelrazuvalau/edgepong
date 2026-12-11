import type { Result } from '@edgepong/domain';
import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SaveFailure, SummaryInput } from '../../../entities/match';
import { useCore } from '../../../shared/api/core';
import { MOTION } from '../../../shared/ui/motion';
import { readElo, type EloRead } from './read-elo';
import type { SummaryFacts } from './summary-facts';
import type { SummaryFrame } from './summary-frame';
import { SAVE_MIN_MS } from './summary-sequence';

/** `input.confirm()`; a throw instead of an answer (a storage failure) is reported here and shown like a refusal. */
async function save(input: SummaryInput): Promise<Result<{ matchId: string }, SaveFailure>> {
  try {
    return await input.confirm();
  } catch (error: unknown) {
    reportError(error);
    return { ok: false, error: { code: 'UNEXPECTED' } };
  }
}

/** A save answered after the summary closed: nobody sees it, so a refusal is reported (a throw already was). */
function traceUnseen(saved: Result<{ matchId: string }, SaveFailure>): void {
  if (!saved.ok && saved.error.code !== 'UNEXPECTED') {
    reportError(new Error(`summary: the save was refused after it closed: ${saved.error.code}`));
  }
}

/** The frame after the Elo read: the Elo beat, else the final actions (`eloFailed` when the read threw or was refused). */
async function eloFrame(read: Promise<EloRead>): Promise<Partial<SummaryFrame>> {
  const elo = await read.catch((error: unknown) => {
    reportError(error);
    return 'failed' as const;
  });
  if (elo === 'failed') return { phase: 'final', eloFailed: true };
  return elo === 'missing' ? { phase: 'final' } : { phase: 'elo', elo };
}

/**
 * Confirm result (MT-7): the loader shows for at least one bounce and as long as `input.confirm()` runs. A refusal
 * or a throw (reported here, shown as `UNEXPECTED`) brings the decision back with the error; a success pops the
 * ball away (`quick`), reads the Elo change (RT-3) and goes to the Elo beat, or straight to the final actions when
 * the match is not rated, the history has no entry for it, or the read failed (`eloFailed`).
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
    const saved = await save(input);
    await minimum;
    if (!mounted.current) {
      traceUnseen(saved);
      return;
    }
    if (!saved.ok) {
      saving.current = false;
      patch({ phase: 'decision', error: saved.error });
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
    const [next] = await Promise.all([eloFrame(readElo(core, ctx, at, facts)), popped]);
    if (mounted.current) patch(next);
  }, [input, facts, core, ctx, setFrame, reduced]);

  return { confirm, saving };
}
