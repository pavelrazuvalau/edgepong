import type { Result } from '@edgepong/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { ScoreEditTarget } from '../../../entities/match';
import type { ApplyEditError } from '../../../features/score-match';
import { editMessage } from './edit-message';

/**
 * The edit form's Apply: `busy` while `onApply` runs (cleared however it ends), `error` the line for a failed apply.
 * A storage failure part-way (`EditThrew`) is reported and said with how much was stored; a rejection (a throw
 * outside the batches) is reported and said like a refusal of nothing stored.
 */
export function useApplyEdit(
  onApply: (target: ScoreEditTarget) => Promise<Result<void, ApplyEditError>>,
  onDone: (() => void) | undefined,
) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const apply = async (target: ScoreEditTarget) => {
    setBusy(true);
    try {
      const r = await onApply(target);
      if (r.ok) {
        onDone?.();
      } else {
        if (typeof r.error !== 'string' && r.error.kind === 'threw') reportError(r.error.thrown);
        setError(editMessage(t, r.error));
      }
    } catch (thrown: unknown) {
      reportError(thrown);
      setError(t('scorer.edit.error.notSaved', { reason: t('refusal.UNEXPECTED') }));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, clearError: () => setError(null), apply };
}
