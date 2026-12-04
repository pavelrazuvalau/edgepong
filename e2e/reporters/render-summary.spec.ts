import { describe, expect, it } from 'vitest';
import { renderSummary, type SummaryTest } from './render-summary.js';

const ok = (title: string, durationMs = 120): SummaryTest => ({
  title,
  location: 'tests/shell.spec.ts:10',
  outcome: 'expected',
  durationMs,
});

describe('renderSummary', () => {
  it('reports counts, run status and total duration for a green run', () => {
    const md = renderSummary({
      title: 'Playwright: @edgepong/e2e',
      status: 'passed',
      durationMs: 12_340,
      tests: [ok('loads the shell'), ok('serves /healthz')],
    });
    expect(md).toContain('## Playwright: @edgepong/e2e');
    expect(md).toContain('✅ **passed**');
    expect(md).toContain('| 2 | 2 | 0 | 0 | 0 | 12.3 s |');
    expect(md).not.toContain('### Failed');
  });

  it('lists failed tests with location and the first error line, and escapes table pipes', () => {
    const md = renderSummary({
      title: 'Playwright: @edgepong/e2e',
      status: 'failed',
      durationMs: 3_000,
      tests: [
        ok('loads the shell'),
        {
          title: 'header a|b',
          location: 'tests/security-headers.spec.ts:7',
          outcome: 'unexpected',
          durationMs: 900,
          error: 'Error: expected 200\n    at line 2',
        },
      ],
    });
    expect(md).toContain('❌ **failed**');
    expect(md).toContain('| 2 | 1 | 1 | 0 | 0 | 3.0 s |');
    expect(md).toContain('### Failed');
    expect(md).toContain(
      '| `tests/security-headers.spec.ts:7` | header a\\|b | Error: expected 200 |',
    );
    expect(md).not.toContain('at line 2');
  });

  it('counts skipped and flaky tests and reports an interrupted or timed-out run as not passed', () => {
    const md = renderSummary({
      title: 'Playwright: @edgepong/e2e',
      status: 'timedout',
      durationMs: 500,
      tests: [
        { ...ok('skipped one'), outcome: 'skipped' },
        { ...ok('flaky one'), outcome: 'flaky' },
      ],
    });
    expect(md).toContain('⚠️ **timedout**');
    expect(md).toContain('| 2 | 0 | 0 | 1 | 1 | 0.5 s |');
  });

  it('lists every test with its outcome and duration in a collapsed section', () => {
    const md = renderSummary({
      title: 'Playwright: @edgepong/e2e',
      status: 'passed',
      durationMs: 1_000,
      tests: [ok('loads the shell', 1_250)],
    });
    expect(md).toContain('<details><summary>All tests (1)</summary>');
    expect(md).toContain('| ✅ | `tests/shell.spec.ts:10` | loads the shell | 1.3 s |');
  });

  it('strips ANSI colour codes from Playwright error messages', () => {
    const md = renderSummary({
      title: 'Playwright: @edgepong/e2e',
      status: 'failed',
      durationMs: 100,
      tests: [
        {
          ...ok('colours'),
          outcome: 'unexpected',
          error:
            '\u001b[2mexpect(\u001b[22m\u001b[31mreceived\u001b[39m\u001b[2m).toBe(expected)\u001b[22m',
        },
      ],
    });
    expect(md).toContain('| expect(received).toBe(expected) |');
    expect(md).not.toContain('\u001b');
  });
});
