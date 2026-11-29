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
});
