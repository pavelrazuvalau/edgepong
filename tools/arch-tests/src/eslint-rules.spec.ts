import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const fixture = (name: string): string =>
  fileURLToPath(new URL(`../fixtures/lint/${name}`, import.meta.url));

async function lint(file: string): Promise<ESLint.LintResult> {
  const eslint = new ESLint({ cwd: root, ignore: false });
  const [result] = await eslint.lintFiles([file]);
  if (!result) throw new Error(`no lint result for ${file}`);
  return result;
}

describe('eslint preset', () => {
  it('reports size limits as warnings, not errors', async () => {
    const result = await lint(fixture('too-long.ts'));
    const bySeverity = (ruleId: string) =>
      result.messages.filter((m) => m.ruleId === ruleId).map((m) => m.severity);
    expect(bySeverity('max-lines')).toEqual([1]);
    expect(bySeverity('max-lines-per-function')).toEqual([1]);
    expect(result.errorCount).toBe(0);
  });

  it('rejects explicit any as an error', async () => {
    const result = await lint(fixture('uses-any.ts'));
    const any = result.messages.filter((m) => m.ruleId === '@typescript-eslint/no-explicit-any');
    expect(any.map((m) => m.severity)).toEqual([2]);
  });

  it('does not apply size limits to spec files', async () => {
    const result = await lint(fixture('long.spec.ts'));
    const size = result.messages.filter(
      (m) => m.ruleId === 'max-lines' || m.ruleId === 'max-lines-per-function',
    );
    expect(size).toEqual([]);
  });

  // Each offender as `<rule> <severity> <name quoted in the message>`.
  const restrictedIn = (result: ESLint.LintResult): string[] =>
    result.messages
      .filter(
        (m) => m.ruleId === 'no-restricted-globals' || m.ruleId === 'no-restricted-properties',
      )
      .map((m) => `${m.ruleId} ${m.severity} ${/'([^']+)'/.exec(m.message)?.[1]}`)
      .sort();

  it('forbids host globals, time and randomness in the app core', async () => {
    const result = await lint(fixture('packages/app-core/src/uses-browser-global.ts'));
    const globals = ['window', 'document', 'indexedDB', 'navigator', 'localStorage'];
    globals.push('sessionStorage', 'crypto', 'Date', 'performance', 'setTimeout', 'setInterval');
    globals.push('clearTimeout', 'clearInterval', 'queueMicrotask');
    expect(restrictedIn(result)).toEqual(
      [
        ...globals.map((g) => `no-restricted-globals 2 ${g}`),
        'no-restricted-properties 2 Math.random',
      ].sort(),
    );
  });

  it('forbids host globals but indexedDB, time, timers and randomness in the IndexedDB store', async () => {
    const result = await lint(fixture('packages/storage-indexeddb/src/uses-host-global.ts'));
    const globals = ['window', 'document', 'navigator', 'localStorage', 'sessionStorage'];
    globals.push('crypto', 'Date', 'setTimeout', 'setInterval', 'setImmediate', 'performance');
    globals.push('clearTimeout', 'clearInterval', 'queueMicrotask');
    expect(restrictedIn(result)).toEqual(
      [
        ...globals.map((g) => `no-restricted-globals 2 ${g}`),
        'no-restricted-properties 2 Math.random',
      ].sort(),
    );
  });

  it('lets app-core spec files use host globals', async () => {
    const result = await lint(fixture('packages/app-core/src/uses-browser-global.spec.ts'));
    expect(restrictedIn(result)).toEqual([]);
  });
});
