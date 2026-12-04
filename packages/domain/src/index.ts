export { err, ok, type Result } from './shared/result.js';
export type { Brand } from './shared/brand.js';
export {
  domainError,
  type DomainError,
  type DomainErrorDetails,
  type DomainErrorOf,
} from './shared/domain-error.js';
export { other, type Side } from './shared/side.js';
export {
  isUuidV7,
  parseMatchId,
  parsePlayerId,
  UUID_V7,
  type MatchId,
  type PlayerId,
} from './shared/ids.js';
export { deriveRandom, seededRandom, shuffle, type RandomSource } from './shared/random.js';
export { createRegistry, type Registry } from './shared/registry.js';
