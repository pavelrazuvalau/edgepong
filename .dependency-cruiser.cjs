/**
 * Architecture boundaries (docs/06-engineering-rules.md §2, docs/03-architecture.md §5).
 * Rule paths are unanchored so they match the real tree and tools/arch-tests/fixtures/depcruise alike.
 * Every rule has a failing fixture in tools/arch-tests/fixtures/depcruise/violations/<rule>/.
 *
 * Third-party / workspace packages are matched by import name OR by resolved node_modules path,
 * so a rule fires whether or not the package is installed or resolvable.
 */
const SERVER = '(?:^|/)apps/server/src';
const MODULES = `${SERVER}/modules`;
const WEB = '(?:^|/)apps/web/src';
const NOT_SPEC = '\\.spec\\.tsx?$';

/** import-name or resolved-path pattern for npm packages (alternatives like `zod|drizzle-orm`). */
const npm = (names) => `(?:^|(?:^|/)node_modules/)(?:${names})(?:/|$)`;
const NEST_OR_DRIZZLE = npm('@nestjs/[^/]+|drizzle-orm');
const EDGEPONG_DOMAIN = `(?:^@edgepong/domain(?:/|$)|(?:^|/)packages/domain/)`;
const EDGEPONG_CONTRACTS = `(?:^@edgepong/contracts(?:/|$)|(?:^|/)packages/contracts/)`;

/** FSD layers, highest first. A layer may import only layers after it. */
const FSD = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'];
// `app` is the top layer: nothing is above it, so it gets no rule.
const fsdLayerOrderRules = FSD.slice(1).map((layer, i) => ({
  name: 'fsd-layer-order',
  comment: `FSD: ${layer} must not import a higher layer (app → pages → widgets → features → entities → shared)`,
  severity: 'error',
  from: { path: `${WEB}/${layer}/` },
  to: { path: `${WEB}/(?:${FSD.slice(0, i + 1).join('|')})/` },
}));

const packageRule = (name, pkg, comment, allowed) => ({
  name,
  comment,
  severity: 'error',
  from: { path: `(?:^|/)packages/${pkg}/src/`, pathNot: NOT_SPEC },
  to: { pathNot: allowed },
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'No import cycles (06 §2: no cycles between modules).',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'module-only-via-index',
      comment: 'modules/A may import modules/B only through modules/B/index.ts.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/` },
      to: {
        path: `${MODULES}/[^/]+/`,
        pathNot: [`${MODULES}/$1/`, `${MODULES}/[^/]+/index\\.ts$`],
      },
    },
    {
      name: 'domain-pure',
      comment:
        'modules/*/domain imports only @edgepong/domain and its own domain/ (no frameworks, no Node).',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/domain/`, pathNot: NOT_SPEC },
      to: { pathNot: [`${MODULES}/$1/domain/`, EDGEPONG_DOMAIN] },
    },
    {
      name: 'application-no-framework',
      comment:
        'modules/*/application uses own domain/ports, @edgepong/domain and contracts: no @nestjs/drizzle, no infrastructure/interface.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/application/`, pathNot: NOT_SPEC },
      to: { path: [NEST_OR_DRIZZLE, `${MODULES}/$1/(?:infrastructure|interface)/`] },
    },
    {
      name: 'infrastructure-allowed',
      comment:
        'modules/*/infrastructure uses application/, domain/, platform/database, drizzle-orm: not interface/, not @nestjs.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/infrastructure/`, pathNot: NOT_SPEC },
      to: { path: [npm('@nestjs/[^/]+'), `${MODULES}/$1/interface/`] },
    },
    {
      name: 'interface-allowed',
      comment:
        'modules/*/interface uses application/, @edgepong/contracts, @nestjs: not domain/, infrastructure/ or drizzle-orm.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/interface/`, pathNot: NOT_SPEC },
      to: {
        path: [npm('drizzle-orm'), `${MODULES}/$1/(?:domain|infrastructure)/`],
      },
    },
    {
      name: 'platform-not-modules',
      comment: 'platform/** does not import modules/**.',
      severity: 'error',
      from: { path: `${SERVER}/platform/` },
      to: { path: `${MODULES}/` },
    },
    packageRule(
      'pkg-domain-no-deps',
      'domain',
      'packages/domain has no dependencies (no packages, no Node APIs).',
      '(?:^|/)packages/domain/src/',
    ),
    packageRule('pkg-contracts-zod-only', 'contracts', 'packages/contracts depends on zod only.', [
      '(?:^|/)packages/contracts/src/',
      npm('zod'),
    ]),
    packageRule(
      'pkg-auth-protocol-contracts-only',
      'auth-protocol',
      'packages/auth-protocol depends on contracts only.',
      ['(?:^|/)packages/auth-protocol/src/', EDGEPONG_CONTRACTS],
    ),
    {
      name: 'pkg-no-node-builtins',
      comment: 'domain, contracts and auth-protocol must not use Node built-ins (spec files may).',
      severity: 'error',
      from: {
        path: '(?:^|/)packages/(?:domain|contracts|auth-protocol)/src/',
        pathNot: NOT_SPEC,
      },
      to: { dependencyTypes: ['core'] },
    },
    ...fsdLayerOrderRules,
    {
      name: 'fsd-no-same-layer-slices',
      comment: 'Slices of the same FSD layer do not import each other.',
      severity: 'error',
      from: { path: `${WEB}/(pages|widgets|features|entities)/([^/]+)/` },
      to: { path: `${WEB}/$1/[^/]+/`, pathNot: `${WEB}/$1/$2/` },
    },
    {
      name: 'fsd-slice-via-index',
      comment: 'A slice is imported only through its index.ts (from inside another slice).',
      severity: 'error',
      from: { path: `${WEB}/((?:pages|widgets|features|entities)/[^/]+)/` },
      to: {
        path: `${WEB}/(?:pages|widgets|features|entities)/[^/]+/`,
        pathNot: [`${WEB}/$1/`, `${WEB}/[^/]+/[^/]+/index\\.tsx?$`],
      },
    },
    {
      name: 'fsd-slice-via-index',
      comment: 'A slice is imported only through its index.ts (from app/shared/display).',
      severity: 'error',
      from: { path: `${WEB}/(?:app|shared|display)/` },
      to: {
        path: `${WEB}/(?:pages|widgets|features|entities)/[^/]+/`,
        pathNot: `${WEB}/[^/]+/[^/]+/index\\.tsx?$`,
      },
    },
  ],
  options: {
    // tools/arch-tests/fixtures hold deliberate violations; never part of the real run.
    exclude: { path: '(?:^|/)tools/arch-tests/fixtures/' },
    doNotFollow: { path: '(?:^|/)node_modules/' },
    tsPreCompilationDeps: true,
    moduleSystems: ['es6', 'cjs'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
