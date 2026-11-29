import type { Type } from '@nestjs/common';
import { afterEach, describe, expect, it } from 'vitest';
import { AuditModule } from '../src/modules/audit/index.js';
import { IdentityModule } from '../src/modules/identity/index.js';
import { LeaguesModule } from '../src/modules/leagues/index.js';
import { MatchesModule } from '../src/modules/matches/index.js';
import { NotificationsModule } from '../src/modules/notifications/index.js';
import { RatingModule } from '../src/modules/rating/index.js';
import { TournamentsModule } from '../src/modules/tournaments/index.js';
import { APP_CONFIG } from '../src/platform/config/app-config.token.js';
import { startTestApp, testConfig, type TestApp } from './helpers/test-app.js';

const MODULES: [string, Type][] = [
  ['IdentityModule', IdentityModule],
  ['LeaguesModule', LeaguesModule],
  ['MatchesModule', MatchesModule],
  ['RatingModule', RatingModule],
  ['TournamentsModule', TournamentsModule],
  ['NotificationsModule', NotificationsModule],
  ['AuditModule', AuditModule],
];

describe('server bootstrap', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });

  it('boots, listens on an ephemeral port and exposes the config', async () => {
    started = await startTestApp({ appCommit: 'abc' });
    expect(started.address).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(started.app.get<{ appCommit: string }>(APP_CONFIG).appCommit).toBe('abc');
  });

  it.each(MODULES)('imports %s through AppModule', async (_name, moduleClass) => {
    started = await startTestApp();
    expect(started.app.get(moduleClass)).toBeInstanceOf(moduleClass);
  });

  it('gives every test app its own data dir', () => {
    expect(testConfig().dataDir).not.toBe(testConfig().dataDir);
  });
});
