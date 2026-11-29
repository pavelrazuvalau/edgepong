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
import { HttpModule } from './platform/http/http.module.js';
import { LoggerModule } from './platform/observability/logger.module.js';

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
  /** `extraModules` is for test-only controllers; production passes none. */
  static register(
    config: AppConfig,
    extraModules: readonly Type[] = [],
    logStream?: NodeJS.WritableStream,
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        LoggerModule.forRoot(config, logStream),
        HttpModule,
        ...extraModules,
      ],
    };
  }
}
