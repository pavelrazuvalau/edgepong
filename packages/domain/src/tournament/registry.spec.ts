import { describe, expect, it } from 'vitest';
import { err, ok } from '../shared/result.js';
import { domainError } from '../shared/domain-error.js';
import type { AnyTournamentFormat } from './format.js';
import { createFormatRegistry } from './registry.js';

const stub: AnyTournamentFormat = {
  id: 'stub',
  validateConfig: () => err(domainError('CONFIG_INVALID')),
  initialize: () => ok({}),
  fixtures: () => [],
  pendingFixtures: () => [],
  applyResult: (s) => ok(s),
  standings: () => [],
  isComplete: () => true,
};

describe('createFormatRegistry', () => {
  it('finds a registered format and lists ids', () => {
    const r = createFormatRegistry([stub]);
    expect(r.ids()).toEqual(['stub']);
    expect(r.get('stub')).toEqual({ ok: true, value: stub });
  });

  it('returns UNKNOWN_STRATEGY for an unknown id', () => {
    expect(createFormatRegistry([stub]).get('nope')).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_STRATEGY', details: { id: 'nope' } },
    });
  });

  it('throws on a duplicate id (programming error)', () => {
    expect(() => createFormatRegistry([stub, stub])).toThrow('Duplicate registry id: stub');
  });
});
