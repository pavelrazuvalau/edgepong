import { describe, expect, it } from 'vitest';
import * as contracts from './index.js';

describe('public surface', () => {
  it('exports every schema', () => {
    for (const k of [
      'ErrorCode',
      'MatchRules',
      'GameScore',
      'MatchOutcome',
      'ScoreEvent',
      'PointReason',
      'ErrorResponse',
      'HealthResponse',
      'CheckResult',
      'ReadyResponse',
      'WsEnvelope',
      'PingMessage',
      'PongMessage',
      'TraceId',
      'RequestId',
      'ConnectionId',
      'CORRELATION_ID_MAX_LENGTH',
      'EmptyInput',
      'IsoDate',
      'ProfileView',
    ]) {
      expect(contracts).toHaveProperty(k);
    }
  });
});
