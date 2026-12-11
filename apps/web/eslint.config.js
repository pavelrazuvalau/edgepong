import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import { edgepongEslint } from '@edgepong/config/eslint';

export default [
  { ignores: ['dist/**', 'dist-catalog/**', 'coverage/**'] },
  ...edgepongEslint(),
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // AnimatePresence mode="popLayout" injects a <style> element, which the CSP forbids (spec §3).
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='mode'][value.value='popLayout']",
          message: 'mode="popLayout" injects a <style> element and breaks the CSP (spec §3).',
        },
        {
          selector:
            "JSXAttribute[name.name='mode'] JSXExpressionContainer > Literal[value='popLayout']",
          message: 'mode="popLayout" injects a <style> element and breaks the CSP (spec §3).',
        },
      ],
    },
  },
  {
    // The display page ships no animation library (spec §3).
    files: ['src/display/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['motion', 'motion/*', 'framer-motion', 'framer-motion/*'],
              message: 'Motion is forbidden under src/display (spec §3).',
            },
          ],
        },
      ],
    },
  },
];
