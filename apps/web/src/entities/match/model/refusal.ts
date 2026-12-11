import type { AppCoreError } from '@edgepong/app-core';

/** A save the core refused (its error value), or one that threw (`UNEXPECTED`: the device's storage failed). */
export type SaveFailure = AppCoreError | { readonly code: 'UNEXPECTED' };

/** How a failed save or score event is told (07 error catalog; the scoring rule's code for `EVENT_REJECTED`). */
export interface Refusal {
  /** The i18n key of its own message; null for a code without one (the caller shows the code). */
  readonly reason: string | null;
  /** The core's code, or the scoring rule's code for a rejected event. */
  readonly code: string;
  /** Trying the same again can succeed: a storage failure, or a record changed meanwhile. Else a retry is pointless. */
  readonly retry: boolean;
}

const RETRYABLE = new Set(['UNEXPECTED', 'CONCURRENT_MODIFICATION']);

/** Codes with their own message under `refusal.*`. */
const KNOWN = new Set([
  ...RETRYABLE,
  // permanent: the match, a player or the league changed elsewhere, or the result itself is wrong
  'MATCH_NOT_LIVE',
  'MATCH_DELETED',
  'MATCH_NOT_FOUND',
  'NOT_A_MEMBER',
  'PLAYER_NOT_FOUND',
  'LEAGUE_NOT_FOUND',
  'RESULT_INVALID',
  // the core asked for a confirmation the client fold did not foresee: client and core disagree (a bug)
  'CONFIRMATION_REQUIRED',
  // scoring rules, from a rejected event
  'TIMEOUT_NOT_ALLOWED',
  'TIMEOUT_ALREADY_TAKEN',
  'EXPEDITE_NOT_ALLOWED',
  'MATCH_SUSPENDED',
  'CARD_SEQUENCE_INVALID',
  'NOTHING_TO_UNDO',
  'WINNER_REQUIRED',
]);

/**
 * The one place a refusal's code becomes a message and a verdict on retrying, for the scorer's status line and the
 * summary's failed save alike.
 */
export function refusal(failure: SaveFailure): Refusal {
  const code: string = failure.code === 'EVENT_REJECTED' ? failure.details.reason : failure.code;
  return {
    reason: KNOWN.has(code) ? `refusal.${code}` : null,
    code,
    retry: RETRYABLE.has(code),
  };
}
