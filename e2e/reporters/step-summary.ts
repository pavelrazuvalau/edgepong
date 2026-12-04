import { appendFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { renderSummary, type SummaryTest } from './render-summary.js';

/**
 * Appends a run summary to the GitHub Actions job summary (`$GITHUB_STEP_SUMMARY`), next to the
 * Vitest summaries of the `check` job. Enabled in playwright.config.ts only on GitHub Actions.
 */
export default class StepSummaryReporter implements Reporter {
  private readonly tests = new Map<TestCase, SummaryTest>();

  onTestEnd(test: TestCase, result: TestResult): void {
    // The last result wins: with retries a test is reported once, by its final outcome.
    this.tests.set(test, {
      // titlePath: ['', project, file, ...describes, title]
      title: test.titlePath().slice(3).join(' › '),
      location: `${relative(process.cwd(), test.location.file)}:${test.location.line}`,
      outcome: test.outcome(),
      durationMs: result.duration,
      ...(result.error?.message !== undefined && { error: result.error.message }),
    });
  }

  onEnd(result: FullResult): void {
    const file = process.env['GITHUB_STEP_SUMMARY'];
    if (file === undefined || file === '') return;
    const title = `Playwright: ${process.env['npm_package_name'] ?? 'e2e'}`;
    appendFileSync(
      file,
      renderSummary({
        title,
        status: result.status,
        durationMs: result.duration,
        tests: [...this.tests.values()],
      }),
    );
  }

  printsToStdio(): boolean {
    return false;
  }
}
