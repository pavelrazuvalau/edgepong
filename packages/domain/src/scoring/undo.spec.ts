import { describe, expect, it } from 'vitest';
import type { ScoreEvent } from './events.js';
import { resolveUndos, UNDOABLE } from './undo.js';

const started: ScoreEvent = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } };
const point: ScoreEvent = { type: 'point.won', side: 'A' };
const undo: ScoreEvent = { type: 'event.undone' };
const swap: ScoreEvent = { type: 'sides.swapped' };
const corrected: ScoreEvent = {
  type: 'result.corrected',
  outcome: { kind: 'walkover', winner: 'A' },
  reason: 'test',
};

describe('resolveUndos', () => {
  it('drops an undone event together with the undo, keeping original indexes', () => {
    const r = resolveUndos([started, point, swap, undo, point]);
    expect(r.ok && r.value.map((e) => e.index)).toEqual([0, 1, 4]);
  });

  it('undoes the newest event, not an earlier point', () => {
    const r = resolveUndos([started, point, swap, undo]);
    expect(r.ok && r.value.map((e) => e.event.type)).toEqual(['match.started', 'point.won']);
  });

  it('two undos remove two events', () => {
    const r = resolveUndos([started, point, point, undo, undo]);
    expect(r.ok && r.value.map((e) => e.index)).toEqual([0]);
  });

  it('rejects an undo with only match.started before it', () => {
    const r = resolveUndos([started, undo]);
    expect(!r.ok && r.error).toMatchObject({ code: 'NOTHING_TO_UNDO', atIndex: 1 });
  });

  it('rejects an undo on an empty log', () => {
    const r = resolveUndos([undo]);
    expect(!r.ok && r.error).toMatchObject({ code: 'NOTHING_TO_UNDO', atIndex: 0 });
  });

  it('rejects an undo once everything undoable was already undone', () => {
    const r = resolveUndos([started, point, undo, undo]);
    expect(!r.ok && r.error).toMatchObject({ code: 'NOTHING_TO_UNDO', atIndex: 3 });
  });

  it('rejects an undo that would have to pass a result.corrected', () => {
    const r = resolveUndos([started, point, corrected, undo]);
    expect(!r.ok && r.error).toMatchObject({ code: 'UNDO_AFTER_CORRECTION', atIndex: 3 });
  });

  it('lists the undoable event types', () => {
    expect([...UNDOABLE].sort()).toEqual(
      [
        'card.issued',
        'expedite.started',
        'let.called',
        'match.abandoned',
        'point.won',
        'server.corrected',
        'sides.swapped',
        'timeout.taken',
      ].sort(),
    );
  });
});
