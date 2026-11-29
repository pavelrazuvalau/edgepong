import { Module, type DynamicModule, type Type } from '@nestjs/common';
import { AuditModule } from './modules/audit/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { LeaguesModule } from './modules/leagues/index.js';
import { MatchesModule } from './modules/matches/index.js';
import { NotificationsModule } from './modules/notifications/index.js';
import { RatingModule } from './modules/rating/index.js';
import { TournamentsModule } from './modules/tournaments/index.js';
import { ConfigModule } from './platform/config/config.module.js';
import type { AppConfig } from './platform/config/config.schema.js';
import { DatabaseModule } from './platform/database/database.module.js';
import { HealthModule } from './platform/health/health.module.js';
import type { StatFs } from './platform/health/disk-space.check.js';
import type { ReadinessCheck } from './platform/health/readiness-check.js';
import { HttpModule } from './platform/http/http.module.js';
import { RealtimeModule } from './platform/realtime/realtime.module.js';
import { LoggerModule } from './platform/observability/logger.module.js';

export interface AppModuleOptions {
  migrationsFolder: string;
  logStream?: NodeJS.WritableStream | undefined;
  extraModules?: readonly Type[] | undefined;
  readinessChecks?: readonly ReadinessCheck[] | undefined;
  statfs?: StatFs | undefined;
}

@Module({
  imports: [
    IdentityModule,
    LeaguesModule,
    MatchesModule,
    RatingModule,
    TournamentsModule,
    NotificationsModule,
    AuditModule,
  ],
})
export class AppModule {
  /** `extraModules`, `readinessChecks` and `statfs` are test-only; production passes neither. */
  static register(config: AppConfig, options: AppModuleOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        LoggerModule.forRoot(config, options.logStream),
        DatabaseModule.forRoot(options.migrationsFolder),
        HealthModule.register(options.readinessChecks, options.statfs),
        HttpModule,
        RealtimeModule,
        ...(options.extraModules ?? []),
      ],
    };
  }
}
