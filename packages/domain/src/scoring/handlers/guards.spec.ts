import { describe, expect, it } from 'vitest';
import { initialFoldState } from '../fold-state.js';
import { scoringPresets } from '../rules.js';
import type { ScoreEvent } from '../events.js';
import { requireNotSuspended } from './guards.js';

const rules = (() => {
  const preset = scoringPresets.get('ittf-11');
  if (!preset.ok) throw new Error('preset');
  return preset.value.rules(2);
})();

const types: readonly ScoreEvent['type'][] = [
  'match.started',
  'point.won',
  'let.called',
  'timeout.taken',
  'card.issued',
  'expedite.started',
  'server.corrected',
  'sides.swapped',
  'result.corrected',
];

describe('requireNotSuspended', () => {
  const suspended = { ...initialFoldState(rules), suspendedBy: 'A' as const };

  it('lets match.abandoned through while suspended', () => {
    expect(requireNotSuspended(suspended, 'match.abandoned').ok).toBe(true);
  });

  it.each(types)('rejects %s while suspended', (type) => {
    const r = requireNotSuspended(suspended, type);
    expect(!r.ok && r.error.code).toBe('MATCH_SUSPENDED');
  });

  it('lets everything through when not suspended', () => {
    for (const type of [...types, 'match.abandoned' as const]) {
      expect(requireNotSuspended(initialFoldState(rules), type).ok).toBe(true);
    }
  });
});
