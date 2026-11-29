import { edgepongEslint } from '@edgepong/config/eslint';

export default [{ ignores: ['playwright-report/**', 'test-results/**'] }, ...edgepongEslint()];
