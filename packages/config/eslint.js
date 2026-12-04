import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const SIZE_EXEMPT = [
  '**/*.spec.ts',
  '**/*.spec.tsx',
  '**/__vectors__/**',
  'apps/server/drizzle/**',
  '**/i18n/**/*.json',
];

/** Size/complexity signals: warnings only (docs/06 §1). */
const sizeRules = {
  'max-lines': ['warn', { max: 300, skipBlankLines: true, skipComments: true }],
  'max-lines-per-function': ['warn', { max: 60, skipBlankLines: true, skipComments: true }],
  complexity: ['warn', 12],
  'max-params': ['warn', 4],
};

/**
 * The app core runs in the browser, on Android and in Node: no own clock, timers or randomness (time and ids come
 * through the Clock / IdGenerator ports). This is a fixed list of the host globals most likely to slip in, not
 * every host global (`fetch`, `location`, `console` are not on it); spec and bench files are exempt.
 */
const APP_CORE_HOST_GLOBALS = [
  'window',
  'document',
  'indexedDB',
  'navigator',
  'localStorage',
  'sessionStorage',
  'crypto',
  'Date',
  'performance',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'queueMicrotask',
];
const appCoreRules = {
  'no-restricted-globals': [
    'error',
    ...APP_CORE_HOST_GLOBALS.map((name) => ({
      name,
      message:
        'The app core uses no host globals: inject a port (Clock, IdGenerator, Store, CoreLogger).',
    })),
  ],
  'no-restricted-properties': [
    'error',
    {
      object: 'Math',
      property: 'random',
      message:
        'No unseeded randomness: ids come from the IdGenerator port, draws from a domain RandomSource (seededRandom in tests).',
    },
  ],
};

/**
 * The IndexedDB store runs where the app core does and keeps its determinism: no clock, randomness or
 * timers (an await on a timer would also end an IndexedDB transaction). The app core's list minus `indexedDB` (its
 * default backend) plus `setImmediate`; the IndexedDB API types it uses (`IDBKeyRange`, `DOMException`) are allowed.
 */
const STORAGE_IDB_HOST_GLOBALS = [
  ...APP_CORE_HOST_GLOBALS.filter((name) => name !== 'indexedDB'),
  'setImmediate',
];
const storageIndexedDbRules = {
  'no-restricted-globals': [
    'error',
    ...STORAGE_IDB_HOST_GLOBALS.map((name) => ({
      name,
      message: 'The IndexedDB store uses no clock, timers or randomness of the host (spec 4a §3).',
    })),
  ],
  'no-restricted-properties': appCoreRules['no-restricted-properties'],
};

/** @returns {import('eslint').Linter.Config[]} */
export function edgepongEslint() {
  return [
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        globals: { ...globals.node },
        parserOptions: { projectService: true },
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
      },
    },
    { files: ['**/*.{js,cjs,mjs}'], ...tseslint.configs.disableTypeChecked },
    { files: ['**/*.{ts,tsx,js,cjs,mjs}'], ignores: SIZE_EXEMPT, rules: sizeRules },
    {
      files: ['**/packages/app-core/src/**/*.ts'],
      ignores: ['**/*.spec.ts', '**/*.bench.ts'],
      rules: appCoreRules,
    },
    {
      files: ['**/packages/storage-indexeddb/src/**/*.ts'],
      ignores: ['**/*.spec.ts', '**/*.bench.ts'],
      rules: storageIndexedDbRules,
    },
    prettier,
  ];
}
