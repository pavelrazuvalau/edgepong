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
/** Test code (specs, benchmarks) may use test tooling and Node APIs. */
const NOT_TEST = '\\.(?:spec|bench)\\.tsx?$';

/** import-name or resolved-path pattern for npm packages (alternatives like `zod|drizzle-orm`). */
const npm = (names) => `(?:^|(?:^|/)node_modules/)(?:${names})(?:/|$)`;
const NEST = npm('@nestjs/[^/]+');
const DRIZZLE = npm('drizzle-orm');
const NESTJS_ZOD = npm('nestjs-zod');
const SERVER_SHARED = `${SERVER}/shared/`;
const PLATFORM_DATABASE = `${SERVER}/platform/database/`;
const EDGEPONG_DOMAIN = `(?:^@edgepong/domain(?:/|$)|(?:^|/)packages/domain/)`;
const EDGEPONG_CONTRACTS = `(?:^@edgepong/contracts(?:/|$)|(?:^|/)packages/contracts/)`;
const EDGEPONG_APP_CORE = `(?:^@edgepong/app-core(?:/|$)|(?:^|/)packages/app-core/)`;
const VITEST = npm('vitest');
/** The in-memory store entry of app-core: by import name, or resolved to its build or source file. */
const APP_CORE_IN_MEMORY =
  '(?:^@edgepong/app-core/in-memory$|(?:^|/)packages/app-core/(?:dist|src)/testing/in-memory-store\\.(?:d\\.ts|js|ts)$)';
/** The component catalog (apps/web/catalog.html): plays the FSD `app` role, imported by nothing. */
const CATALOG = `${WEB}/catalog/`;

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
  from: { path: `(?:^|/)packages/${pkg}/src/`, pathNot: NOT_TEST },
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
      from: { path: `${MODULES}/([^/]+)/domain/`, pathNot: NOT_TEST },
      to: { pathNot: [`${MODULES}/$1/domain/`, EDGEPONG_DOMAIN] },
    },
    {
      name: 'application-no-framework',
      comment:
        'modules/*/application is an allow-list: own domain/, application/ (incl. ports/), server shared/, @edgepong/domain, @edgepong/contracts. Nothing else.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/application/`, pathNot: NOT_TEST },
      to: {
        pathNot: [
          `${MODULES}/$1/(?:domain|application|ports)/`,
          SERVER_SHARED,
          EDGEPONG_DOMAIN,
          EDGEPONG_CONTRACTS,
        ],
      },
    },
    {
      name: 'infrastructure-allowed',
      comment:
        'modules/*/infrastructure is an allow-list: own application/, domain/, ports/, infrastructure/, server shared/, other modules via their index.ts only, platform/database, drizzle-orm, @nestjs/*, @edgepong/domain, @edgepong/contracts.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/infrastructure/`, pathNot: NOT_TEST },
      to: {
        pathNot: [
          `${MODULES}/$1/(?:application|domain|ports|infrastructure)/`,
          `${MODULES}/[^/]+/index\\.ts$`,
          PLATFORM_DATABASE,
          SERVER_SHARED,
          DRIZZLE,
          NEST,
          EDGEPONG_DOMAIN,
          EDGEPONG_CONTRACTS,
        ],
      },
    },
    {
      name: 'interface-allowed',
      comment:
        'modules/*/interface is an allow-list: own application/, interface/, server shared/, @edgepong/contracts, @edgepong/domain, @nestjs/*, nestjs-zod.',
      severity: 'error',
      from: { path: `${MODULES}/([^/]+)/interface/`, pathNot: NOT_TEST },
      to: {
        pathNot: [
          `${MODULES}/$1/(?:application|interface)/`,
          SERVER_SHARED,
          EDGEPONG_CONTRACTS,
          EDGEPONG_DOMAIN,
          NEST,
          NESTJS_ZOD,
        ],
      },
    },
    {
      name: 'platform-not-modules',
      comment: 'platform/** does not import modules/**.',
      severity: 'error',
      from: { path: `${SERVER}/platform/` },
      to: { path: `${MODULES}/` },
    },
    {
      name: 'server-shared-pure',
      comment:
        'apps/server/src/shared is the framework-free kernel: no @nestjs/*, drizzle-orm, platform/** or modules/**.',
      severity: 'error',
      from: { path: SERVER_SHARED, pathNot: NOT_TEST },
      to: { path: [NEST, DRIZZLE, `${SERVER}/platform/`, `${MODULES}/`] },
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
    packageRule(
      'pkg-app-core-deps',
      'app-core',
      'packages/app-core depends on domain, contracts and zod only; vitest is allowed for src/testing/** (see app-core-vitest-only-in-testing).',
      ['(?:^|/)packages/app-core/src/', EDGEPONG_DOMAIN, EDGEPONG_CONTRACTS, npm('zod'), VITEST],
    ),
    packageRule(
      'pkg-storage-indexeddb-deps',
      'storage-indexeddb',
      'packages/storage-indexeddb depends on app-core, contracts and zod only.',
      ['(?:^|/)packages/storage-indexeddb/src/', EDGEPONG_APP_CORE, EDGEPONG_CONTRACTS, npm('zod')],
    ),
    {
      name: 'app-core-vitest-only-in-testing',
      comment:
        'Only packages/app-core/src/testing/** (the @edgepong/app-core/testing entry) may import vitest; the production entry never loads it.',
      severity: 'error',
      from: {
        path: '(?:^|/)packages/app-core/src/',
        pathNot: ['(?:^|/)packages/app-core/src/testing/', NOT_TEST],
      },
      to: { path: VITEST },
    },
    {
      name: 'app-core-testing-only-in-tests',
      comment:
        'Production code of packages/app-core never imports its src/testing/** (test wiring must not ship in dist); only test files and testing/** itself may.',
      severity: 'error',
      from: {
        path: '(?:^|/)packages/app-core/src/',
        pathNot: ['(?:^|/)packages/app-core/src/testing/', NOT_TEST],
      },
      to: { path: '(?:^|/)packages/app-core/src/testing/' },
    },
    {
      name: 'pkg-no-node-builtins',
      comment:
        'domain, contracts, auth-protocol, app-core and storage-indexeddb must not use Node built-ins (test files may).',
      severity: 'error',
      from: {
        path: '(?:^|/)packages/(?:domain|contracts|auth-protocol|app-core|storage-indexeddb)/src/',
        pathNot: NOT_TEST,
      },
      to: { dependencyTypes: ['core'] },
    },
    ...fsdLayerOrderRules,
    {
      name: 'fsd-layer-order',
      comment:
        'FSD: display is a top-level entry beside app and may import only widgets, entities, shared.',
      severity: 'error',
      from: { path: `${WEB}/display/` },
      to: { path: `${WEB}/(?:app|pages|features)/` },
    },
    {
      name: 'fsd-layer-order',
      comment: 'FSD: no layer imports display (display and app do not import each other).',
      severity: 'error',
      from: { path: `${WEB}/(?:${FSD.join('|')})/` },
      to: { path: `${WEB}/display/` },
    },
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
      comment: 'A slice is imported only through its index.ts (from app/catalog/shared/display).',
      severity: 'error',
      from: { path: `${WEB}/(?:app|catalog|shared|display)/` },
      to: {
        path: `${WEB}/(?:pages|widgets|features|entities)/[^/]+/`,
        pathNot: `${WEB}/[^/]+/[^/]+/index\\.tsx?$`,
      },
    },
    {
      name: 'catalog-isolated',
      comment:
        'The catalog (src/catalog, a separate Vite entry outside the production build) plays the app role: nothing else in apps/web/src imports it.',
      severity: 'error',
      from: { path: `${WEB}/`, pathNot: CATALOG },
      to: { path: CATALOG },
    },
    {
      name: 'in-memory-only-catalog',
      comment:
        'Only the catalog, spec files and the spec helpers in apps/web/src/test-utils/ may import ' +
        '@edgepong/app-core/in-memory; the app never runs on the in-memory store.',
      severity: 'error',
      from: { path: '(?:^|/)apps/', pathNot: [CATALOG, `${WEB}/test-utils/`, '\\.spec\\.tsx?$'] },
      to: { path: APP_CORE_IN_MEMORY },
    },
    {
      name: 'test-utils-only-specs',
      comment:
        'The spec helpers in apps/web/src/test-utils/ (which may run on the in-memory store) are imported only by ' +
        'spec files, the vitest setup (src/test-setup.ts) and test-utils itself; app and catalog code never.',
      severity: 'error',
      from: {
        path: `${WEB}/`,
        pathNot: [`${WEB}/test-utils/`, `${WEB}/test-setup\\.ts$`, '\\.spec\\.tsx?$'],
      },
      to: { path: `${WEB}/test-utils/` },
    },
  ],
  options: {
    // tools/arch-tests/fixtures hold deliberate violations; never part of the real run.
    exclude: { path: '(?:^|/)tools/arch-tests/fixtures/' },
    // Our own build output (<workspace package>/dist/, apps/web/dist-catalog/) is kept as a dependency target
    // but not cruised further. It must not be excluded: a workspace import such as
    // `@edgepong/app-core/in-memory` resolves into packages/app-core/dist/, and an excluded target drops the
    // dependency before any rule (in-memory-only-catalog) sees it. The pattern is unanchored so the
    // arch-test fixtures, cruised with their own baseDir, model it too.
    doNotFollow: {
      path: ['(?:^|/)node_modules/', '(?:^|/)(?:apps|packages|tools|e2e)/[^/]+/dist(?:-catalog)?/'],
    },
    tsPreCompilationDeps: true,
    moduleSystems: ['es6', 'cjs'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
