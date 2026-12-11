import type { TFunction } from 'i18next';
import type { ApplyEditError } from '../../../features/score-match';
import { errorMessage } from './error-message';

/**
 * The edit form's line for a failed apply: the plan's own reason, or the core's refusal (or a storage failure, said
 * as `UNEXPECTED`) and how much was stored.
 */
export function editMessage(t: TFunction, error: ApplyEditError): string {
  if (typeof error === 'string') return t(`scorer.edit.error.${error}`);
  const reason = error.kind === 'threw' ? t('refusal.UNEXPECTED') : errorMessage(t, error.error);
  return error.applied === 0
    ? t('scorer.edit.error.notSaved', { reason })
    : t('scorer.edit.error.partial', { applied: error.applied, total: error.total, reason });
}
