import type { Brand } from './brand.js';

export type PlayerId = Brand<string, 'PlayerId'>;
export type MatchId = Brand<string, 'MatchId'>;

/** A lower-case UUID version 7 (RFC 9562), the only id format the domain accepts. */
export const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const isUuidV7 = (s: string): boolean => UUID_V7.test(s);

/** Brands `s` as a `PlayerId` when it is a UUID v7, else null. */
export const parsePlayerId = (s: string): PlayerId | null => (isUuidV7(s) ? (s as PlayerId) : null);

/** Brands `s` as a `MatchId` when it is a UUID v7, else null. */
export const parseMatchId = (s: string): MatchId | null => (isUuidV7(s) ? (s as MatchId) : null);
