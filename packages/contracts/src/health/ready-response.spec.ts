import { describe, expect, it } from 'vitest';
import { CheckResult, ReadyResponse } from './ready-response.js';

const ok = { status: 'ok' } as const;

describe('CheckResult', () => {
  it('accepts ok/fail with optional detail and rejects other status', () => {
    expect(CheckResult.safeParse({ status: 'fail', detail: 'disk full' }).success).toBe(true);
    expect(CheckResult.safeParse({ status: 'maybe' }).success).toBe(false);
  });
});

describe('ReadyResponse', () => {
  it('parses a valid sample', () => {
    const r = { status: 'ready', checks: { database: ok, migrations: ok, diskSpace: ok } };
    expect(ReadyResponse.safeParse(r).success).toBe(true);
  });
  it('rejects a missing check and an unknown status', () => {
    expect(
      ReadyResponse.safeParse({ status: 'ready', checks: { database: ok, migrations: ok } })
        .success,
    ).toBe(false);
    expect(
      ReadyResponse.safeParse({
        status: 'up',
        checks: { database: ok, migrations: ok, diskSpace: ok },
      }).success,
    ).toBe(false);
  });
});
