import type { AppCoreError } from '@edgepong/app-core';
import type { TFunction } from 'i18next';

/** Refusals with their own message; any other code reads "That was not saved (CODE)". */
const KNOWN = new Set([
  'TIMEOUT_NOT_ALLOWED',
  'TIMEOUT_ALREADY_TAKEN',
  'EXPEDITE_NOT_ALLOWED',
  'MATCH_SUSPENDED',
  'CARD_SEQUENCE_INVALID',
  'NOTHING_TO_UNDO',
  'WINNER_REQUIRED',
  'CONCURRENT_MODIFICATION',
]);

/** The scorer's line for a refusal of the core; a rejected event is told by the scoring rule that refused it. */
export function errorMessage(t: TFunction, error: AppCoreError): string {
  const code: string = error.code === 'EVENT_REJECTED' ? error.details.reason : error.code;
  return KNOWN.has(code) ? t(`scorer.error.${code}`) : t('scorer.error.other', { code });
}
