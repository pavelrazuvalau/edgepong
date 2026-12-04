/** Markdown for the GitHub Actions job summary of a Playwright run (pure; the reporter feeds it). */

export type SummaryOutcome = 'expected' | 'unexpected' | 'flaky' | 'skipped';

export interface SummaryTest {
  readonly title: string;
  /** `file:line`, relative to the e2e package. */
  readonly location: string;
  readonly outcome: SummaryOutcome;
  readonly durationMs: number;
  /** First failure message, when the test failed. */
  readonly error?: string;
}

export interface SummaryRun {
  readonly title: string;
  /** Playwright's `FullResult.status`: passed, failed, timedout or interrupted. */
  readonly status: string;
  readonly durationMs: number;
  readonly tests: readonly SummaryTest[];
}

const ICON: Record<SummaryOutcome, string> = {
  expected: '✅',
  unexpected: '❌',
  flaky: '🔁',
  skipped: '⏭️',
};

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
// Playwright colours `expect` messages with ANSI SGR codes; the summary is plain markdown.
// eslint-disable-next-line no-control-regex -- matching the ESC control character is the point
const ANSI = /\u001b\[[0-9;]*m/g;
const cell = (text: string): string =>
  text.replace(ANSI, '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const firstLine = (text: string): string => text.split('\n')[0] ?? '';
const statusIcon = (status: string): string =>
  status === 'passed' ? '✅' : status === 'failed' ? '❌' : '⚠️';

export function renderSummary(run: SummaryRun): string {
  const count = (o: SummaryOutcome): number => run.tests.filter((t) => t.outcome === o).length;
  const failed = run.tests.filter((t) => t.outcome === 'unexpected');
  const lines = [
    `## ${run.title}`,
    '',
    `${statusIcon(run.status)} **${run.status}**`,
    '',
    '| Tests | Passed | Failed | Flaky | Skipped | Duration |',
    '|---:|---:|---:|---:|---:|---:|',
    `| ${run.tests.length} | ${count('expected')} | ${failed.length} | ${count('flaky')} | ${count('skipped')} | ${seconds(run.durationMs)} |`,
  ];
  if (failed.length > 0) {
    lines.push('', '### Failed', '', '| Location | Test | Error |', '|---|---|---|');
    for (const t of failed) {
      lines.push(`| \`${t.location}\` | ${cell(t.title)} | ${cell(firstLine(t.error ?? ''))} |`);
    }
  }
  lines.push(
    '',
    `<details><summary>All tests (${run.tests.length})</summary>`,
    '',
    '| | Location | Test | Duration |',
    '|---|---|---|---:|',
    ...run.tests.map(
      (t) =>
        `| ${ICON[t.outcome]} | \`${t.location}\` | ${cell(t.title)} | ${seconds(t.durationMs)} |`,
    ),
    '',
    '</details>',
    '',
  );
  return lines.join('\n');
}
