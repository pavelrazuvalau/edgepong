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
    prettier,
  ];
}
