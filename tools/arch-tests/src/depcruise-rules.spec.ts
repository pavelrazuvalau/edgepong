import { fileURLToPath } from 'node:url';
import { cruise, type IConfiguration } from 'dependency-cruiser';
import extractConfig from 'dependency-cruiser/config-utl/extract-depcruise-config';
import { describe, expect, it } from 'vitest';

const rootDir = fileURLToPath(new URL('../../../', import.meta.url));
const config: IConfiguration = await extractConfig(`${rootDir}.dependency-cruiser.cjs`);
const fixturesDir = fileURLToPath(new URL('../fixtures/depcruise/', import.meta.url));

const RULES = [
  'no-circular',
  'module-only-via-index',
  'domain-pure',
  'application-no-framework',
  'infrastructure-allowed',
  'interface-allowed',
  'platform-not-modules',
  'pkg-domain-no-deps',
  'pkg-contracts-zod-only',
  'pkg-auth-protocol-contracts-only',
  'pkg-no-node-builtins',
  'fsd-layer-order',
  'fsd-no-same-layer-slices',
  'fsd-slice-via-index',
] as const;

interface Violation {
  rule: string;
  from: string;
  to: string;
}

// Each fixture tree is cruised on its own with baseDir = the tree, so the unanchored rule paths
// are exercised against paths like `apps/server/src/modules/a/...`, exactly as in the real repo.
async function violationsIn(tree: string): Promise<Violation[]> {
  const baseDir = `${fixturesDir}${tree}`;
  const { output } = await cruise(['.'], {
    ...config.options,
    ruleSet: config,
    baseDir,
    validate: true,
  });
  if (typeof output === 'string') throw new Error('expected a cruise result object');
  return output.summary.violations.map((v) => ({
    rule: v.rule.name,
    from: v.from,
    to: v.to,
  }));
}

describe('dependency-cruiser boundaries', () => {
  it('declares exactly the documented rules', () => {
    // FSD rules may be split in several entries that share one name.
    const names = new Set((config.forbidden ?? []).map((r) => r.name));
    expect([...names].sort()).toEqual([...RULES].sort());
  });

  it.each(RULES)('rule %s fires on its fixture', async (rule) => {
    const violations = await violationsIn(`violations/${rule}`);
    expect(violations.map((v) => v.rule)).toContain(rule);
  });

  it('reports nothing for the clean fixture tree', async () => {
    expect(await violationsIn('clean')).toEqual([]);
  });
});
