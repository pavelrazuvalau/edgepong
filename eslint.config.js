import { edgepongEslint } from '@edgepong/config/eslint';

export default [
  { ignores: ['**/dist/**', '**/build/**', '**/coverage/**', 'tools/arch-tests/fixtures/**'] },
  ...edgepongEslint(),
];
