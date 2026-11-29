import { Module, type DynamicModule } from '@nestjs/common';
import { APP_CONFIG } from '../config/app-config.token.js';
import type { AppConfig } from '../config/config.schema.js';
import { DatabaseService, MIGRATIONS_FOLDER } from '../database/database.module.js';
import { DatabaseCheck } from './database.check.js';
import { DiskSpaceCheck, type StatFs } from './disk-space.check.js';
import { HealthController } from './health.controller.js';
import { MigrationsCheck } from './migrations.check.js';
import { READINESS_CHECKS, type ReadinessCheck } from './readiness-check.js';

@Module({})
export class HealthModule {
  /** `readinessChecks` replaces the default set, `statfs` replaces the disk probe (tests only). */
  static register(readinessChecks?: readonly ReadinessCheck[], statfs?: StatFs): DynamicModule {
    return {
      module: HealthModule,
      controllers: [HealthController],
      providers: [
        readinessChecks
          ? { provide: READINESS_CHECKS, useValue: readinessChecks }
          : {
              provide: READINESS_CHECKS,
              inject: [DatabaseService, MIGRATIONS_FOLDER, APP_CONFIG],
              useFactory: (
                database: DatabaseService,
                migrationsFolder: string,
                config: AppConfig,
              ): ReadinessCheck[] => [
                new DatabaseCheck(database),
                new MigrationsCheck(database, migrationsFolder),
                new DiskSpaceCheck(config.dataDir, statfs),
              ],
            },
      ],
    };
  }
}
