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
];
