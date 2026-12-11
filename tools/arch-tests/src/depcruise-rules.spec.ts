import { readdirSync } from 'node:fs';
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
  'server-shared-pure',
  'pkg-domain-no-deps',
  'pkg-contracts-zod-only',
  'pkg-auth-protocol-contracts-only',
  'pkg-no-node-builtins',
  'pkg-app-core-deps',
  'pkg-storage-indexeddb-deps',
  'app-core-vitest-only-in-testing',
  'app-core-testing-only-in-tests',
  'fsd-layer-order',
  'fsd-no-same-layer-slices',
  'fsd-slice-via-index',
  'catalog-isolated',
  'in-memory-only-catalog',
  'test-utils-only-specs',
] as const;

// Each fixture tree is cruised on its own with baseDir = the tree, so the unanchored rule paths
// are exercised against paths like `apps/server/src/modules/a/...`, exactly as in the real repo.
async function violationsIn(tree: string): Promise<string[]> {
  const baseDir = `${fixturesDir}${tree}`;
  const { output } = await cruise(['.'], {
    ...config.options,
    ruleSet: config,
    baseDir,
    validate: true,
  });
  if (typeof output === 'string') throw new Error('expected a cruise result object');
  return output.summary.violations.map((v) => `${v.rule.name} ${v.from}`).sort();
}

const M = 'apps/server/src/modules';
const W = 'apps/web/src';
const at = (rule: string, ...froms: string[]): string[] => froms.map((f) => `${rule} ${f}`);

// FSD layer order: [importing layer, imported layer] pairs that must each be rejected.
const FSD_ORDER = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'];
const higher = FSD_ORDER.flatMap((from, i) =>
  FSD_ORDER.slice(0, i).map((to) => [from, to] as const),
);
const displayPairs = [
  ...['app', 'pages', 'features'].map((to) => ['display', to] as const),
  ...FSD_ORDER.map((from) => [from, 'display'] as const),
];
const layerOrder = [...higher, ...displayPairs].flatMap(([from, to]) =>
  at('fsd-layer-order', `${W}/${from}/bad/to-${to}.ts`),
);

// The exact set of "<rule> <offending file>" a violation fixture must produce: nothing more
// (no stray rule), nothing less (no offender masked by another).
const EXPECTED: Record<string, string[]> = {
  'no-circular': at('no-circular', `${M}/a/x.ts`),
  'module-only-via-index': at('module-only-via-index', `${M}/b/b.module.ts`),
  'domain-pure': at(
    'domain-pure',
    ...['uses-nest', 'uses-zod', 'uses-node-fs', 'uses-application'].map(
      (f) => `${M}/a/domain/${f}.ts`,
    ),
  ),
  'application-no-framework': at(
    'application-no-framework',
    ...[
      'uses-nest',
      'uses-drizzle',
      'uses-infra',
      'uses-interface',
      'uses-zod',
      'uses-node-fs',
      'uses-platform',
      'uses-other-module',
    ].map((f) => `${M}/a/application/${f}.ts`),
  ),
  'infrastructure-allowed': at(
    'infrastructure-allowed',
    ...['uses-interface', 'uses-platform-other', 'uses-random-npm', 'uses-node-fs'].map(
      (f) => `${M}/a/infrastructure/${f}.ts`,
    ),
  ),
  'infrastructure-other-module': [
    ...at('infrastructure-allowed', `${M}/a/infrastructure/uses-other-module-internals.ts`),
    ...at('module-only-via-index', `${M}/a/infrastructure/uses-other-module-internals.ts`),
  ],
  'interface-allowed': at(
    'interface-allowed',
    ...['uses-drizzle', 'uses-domain', 'uses-infra', 'uses-platform', 'uses-zod'].map(
      (f) => `${M}/a/interface/${f}.ts`,
    ),
  ),
  'platform-not-modules': at('platform-not-modules', 'apps/server/src/platform/bad.ts'),
  'server-shared-pure': at(
    'server-shared-pure',
    ...['uses-nest', 'uses-drizzle', 'uses-platform', 'uses-module'].map(
      (f) => `apps/server/src/shared/${f}.ts`,
    ),
  ),
  'pkg-domain-no-deps': at(
    'pkg-domain-no-deps',
    'packages/domain/src/bad.ts',
    'packages/domain/src/bad-workspace.ts',
  ),
  'pkg-contracts-zod-only': at(
    'pkg-contracts-zod-only',
    'packages/contracts/src/uses-nest.ts',
    'packages/contracts/src/uses-domain.ts',
  ),
  'pkg-auth-protocol-contracts-only': at(
    'pkg-auth-protocol-contracts-only',
    'packages/auth-protocol/src/bad.ts',
  ),
  'pkg-no-node-builtins': [
    ...at(
      'pkg-no-node-builtins',
      ...['domain', 'contracts', 'auth-protocol', 'app-core', 'storage-indexeddb'].map(
        (p) => `packages/${p}/src/bad.ts`,
      ),
    ),
    ...at('pkg-domain-no-deps', 'packages/domain/src/bad.ts'),
    ...at('pkg-contracts-zod-only', 'packages/contracts/src/bad.ts'),
    ...at('pkg-auth-protocol-contracts-only', 'packages/auth-protocol/src/bad.ts'),
    ...at('pkg-app-core-deps', 'packages/app-core/src/bad.ts'),
    ...at('pkg-storage-indexeddb-deps', 'packages/storage-indexeddb/src/bad.ts'),
  ],
  'pkg-app-core-deps': [
    ...at(
      'pkg-app-core-deps',
      ...['uses-react', 'uses-node-fs', 'uses-storage-indexeddb'].map(
        (f) => `packages/app-core/src/${f}.ts`,
      ),
    ),
    ...at('pkg-no-node-builtins', 'packages/app-core/src/uses-node-fs.ts'),
  ],
  'pkg-storage-indexeddb-deps': at(
    'pkg-storage-indexeddb-deps',
    ...['uses-drizzle', 'uses-domain'].map((f) => `packages/storage-indexeddb/src/${f}.ts`),
  ),
  'app-core-vitest-only-in-testing': at(
    'app-core-vitest-only-in-testing',
    'packages/app-core/src/shared/x.ts',
  ),
  'app-core-testing-only-in-tests': at(
    'app-core-testing-only-in-tests',
    'packages/app-core/src/players/players-fixture.ts',
  ),
  'fsd-layer-order': layerOrder,
  'fsd-no-same-layer-slices': at(
    'fsd-no-same-layer-slices',
    ...['pages', 'widgets', 'features', 'entities'].map((l) => `${W}/${l}/a/index.ts`),
  ),
  'fsd-slice-via-index--from-slice': at('fsd-slice-via-index', `${W}/widgets/w/index.ts`),
  'fsd-slice-via-index--from-app': at('fsd-slice-via-index', `${W}/app/main.ts`),
  'fsd-slice-via-index--from-shared': [
    ...at('fsd-slice-via-index', `${W}/shared/main.ts`),
    ...at('fsd-layer-order', `${W}/shared/main.ts`),
  ],
  'fsd-slice-via-index--from-display': at('fsd-slice-via-index', `${W}/display/main.ts`),
  'fsd-slice-via-index--from-catalog': at('fsd-slice-via-index', `${W}/catalog/main.ts`),
  'catalog-isolated': at(
    'catalog-isolated',
    ...['app/app.ts', 'pages/home/index.ts', 'shared/ui/x.ts', 'display/main.ts'].map(
      (f) => `${W}/${f}`,
    ),
  ),
  'in-memory-only-catalog': at(
    'in-memory-only-catalog',
    ...[
      'app/core.ts',
      'pages/scorer/resolved.ts',
      'shared/api/core.ts',
      'widgets/scorer/model/session.bench.ts',
    ].map((f) => `${W}/${f}`),
  ),
  'test-utils-only-specs': at(
    'test-utils-only-specs',
    ...['catalog/main.ts', 'pages/home/probe.ts'].map((f) => `${W}/${f}`),
  ),
};

describe('dependency-cruiser boundaries', () => {
  it('declares exactly the documented rules', () => {
    // FSD rules may be split in several entries that share one name.
    const names = new Set((config.forbidden ?? []).map((r) => r.name));
    expect([...names].sort()).toEqual([...RULES].sort());
  });

  it('has a fixture for every case and a case for every fixture', () => {
    const dirs = readdirSync(`${fixturesDir}violations`).sort();
    expect(dirs).toEqual(Object.keys(EXPECTED).sort());
  });

  it('exercises every rule in at least one fixture', () => {
    const fired = new Set(
      Object.values(EXPECTED)
        .flat()
        .map((e) => e.split(' ')[0]),
    );
    expect([...fired].sort()).toEqual([...RULES].sort());
  });

  it.each(Object.entries(EXPECTED))(
    '%s reports exactly the expected offenders',
    async (tree, expected) => {
      expect(await violationsIn(`violations/${tree}`)).toEqual([...expected].sort());
    },
  );

  it('reports nothing for the clean fixture tree', async () => {
    expect(await violationsIn('clean')).toEqual([]);
  });
});
