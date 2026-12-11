import type { AppCoreError } from '@edgepong/app-core';
import type { TFunction } from 'i18next';
import { refusal } from '../../../entities/match';

/** The scorer's line for a refusal of the core (`refusal`); a code without a message reads "That was not saved (CODE)". */
export function errorMessage(t: TFunction, error: AppCoreError): string {
  const { reason, code } = refusal(error);
  return reason === null ? t('scorer.error.other', { code }) : t(reason);
}
