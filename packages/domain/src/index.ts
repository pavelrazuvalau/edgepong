export { err, ok, type Result } from './shared/result.js';
export type { Brand } from './shared/brand.js';
export { domainError, type DomainError, type DomainErrorDetails } from './shared/domain-error.js';
export { other, type Side } from './shared/side.js';
export type { MatchId, PlayerId } from './shared/ids.js';
export { deriveRandom, seededRandom, shuffle, type RandomSource } from './shared/random.js';
export { createRegistry, type Registry } from './shared/registry.js';
