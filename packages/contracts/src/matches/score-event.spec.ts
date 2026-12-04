import { describe, expect, it } from 'vitest';
import { PointReason, ScoreEvent } from './score-event.js';

const outcome = { kind: 'walkover', winner: 'A' };
const samples: readonly unknown[] = [
  { type: 'match.started', firstServer: 'A', sides: { left: 'B' } },
  { type: 'point.won', side: 'A' },
  { type: 'point.won', side: 'B', reason: 'service-fault' },
  { type: 'let.called' },
  { type: 'let.called', reason: 'net-serve' },
  { type: 'timeout.taken', side: 'both' },
  { type: 'card.issued', side: 'A', card: 'yellow-red', note: 'x' },
  { type: 'expedite.started', ballInPlay: false },
  { type: 'server.corrected', server: 'B' },
  { type: 'sides.swapped' },
  { type: 'event.undone' },
  { type: 'match.abandoned', reason: 'retired', winner: 'A' },
  { type: 'match.abandoned', reason: 'other' },
  { type: 'result.corrected', outcome, reason: 'typo' },
];

describe('ScoreEvent', () => {
  it('parses a valid sample of each of the 11 types', () => {
    for (const s of samples) expect(ScoreEvent.safeParse(s).success).toBe(true);
    expect(new Set(samples.map((s) => (s as { type: string }).type)).size).toBe(11);
  });
  it('rejects expedite.started without ballInPlay', () => {
    expect(ScoreEvent.safeParse({ type: 'expedite.started' }).success).toBe(false);
  });
  it('rejects a penalty point and an unknown type', () => {
    expect(ScoreEvent.safeParse({ type: 'point.won', side: 'A', reason: 'penalty' }).success).toBe(
      false,
    );
    expect(ScoreEvent.safeParse({ type: 'nope' }).success).toBe(false);
  });
  it('rejects an extra key and a bad side', () => {
    expect(ScoreEvent.safeParse({ type: 'sides.swapped', extra: 1 }).success).toBe(false);
    expect(ScoreEvent.safeParse({ type: 'point.won', side: 'C' }).success).toBe(false);
  });
  it('PointReason includes penalty', () => {
    expect(PointReason.safeParse('penalty').success).toBe(true);
  });
});
