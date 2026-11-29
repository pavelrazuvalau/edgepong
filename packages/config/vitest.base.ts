import type { ViteUserConfig as UserConfig } from 'vitest/config';

// On GitHub Actions Vitest auto-adds the `github-actions` reporter (PR annotations + job summary in
// $GITHUB_STEP_SUMMARY). Configured explicitly here only to give every package's summary its own title.
const inGithubActions = process.env['GITHUB_ACTIONS'] === 'true';
const packageName = process.env['npm_package_name'] ?? 'tests';

export const baseVitestConfig: UserConfig = {
  test: {
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    ...(inGithubActions && {
      reporters: [
        'default',
        ['github-actions', { jobSummary: { title: `Vitest: ${packageName}` } }],
      ],
    }),
  },
};
