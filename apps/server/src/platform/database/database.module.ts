import { constants } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import {
  Global,
  Inject,
  Injectable,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type Database from 'better-sqlite3';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { PinoLogger } from 'nestjs-pino';
import { APP_CONFIG } from '../config/app-config.token.js';
import type { AppConfig } from '../config/config.schema.js';
import { LOG_EVENTS } from '../observability/log-events.js';
import { migrationStatus, runMigrations } from './migrate.js';
import { openDatabase } from './sqlite.js';

export const MIGRATIONS_FOLDER: unique symbol = Symbol('MIGRATIONS_FOLDER');

/** Owns the SQLite connection: opens it and applies migrations before the app listens. */
@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private handle: { sqlite: Database.Database; db: BetterSQLite3Database } | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(MIGRATIONS_FOLDER) private readonly migrationsFolder: string,
    private readonly logger: PinoLogger,
  ) {}

  get sqlite(): Database.Database {
    return this.open().sqlite;
  }

  get db(): BetterSQLite3Database {
    return this.open().db;
  }

  async onModuleInit(): Promise<void> {
    await this.ensureWritableDataDir();
    const { sqlite, db } = (this.handle = openDatabase(this.config.dataDir));
    try {
      this.migrate(sqlite, db);
    } catch (error) {
      this.logger.logger.error(
        { event: LOG_EVENTS.migrationFailed, err: error },
        'migration failed',
      );
      throw error;
    }
  }

  private migrate(sqlite: Database.Database, db: BetterSQLite3Database): void {
    const before = migrationStatus(sqlite, this.migrationsFolder);
    runMigrations(db, this.migrationsFolder);
    const after = migrationStatus(sqlite, this.migrationsFolder);
    if (after.applied > before.applied) {
      this.logger.logger.info(
        { event: LOG_EVENTS.migrationApplied, ...after, previous: before.applied },
        'migrations applied',
      );
    }
  }

  onModuleDestroy(): void {
    this.handle?.sqlite.close();
    this.handle = undefined;
  }

  private open() {
    if (!this.handle) throw new Error('Database is not initialised');
    return this.handle;
  }

  private async ensureWritableDataDir(): Promise<void> {
    const { dataDir } = this.config;
    try {
      await mkdir(dataDir, { recursive: true });
      await access(dataDir, constants.R_OK | constants.W_OK | constants.X_OK);
    } catch (error) {
      this.logger.logger.error(
        { event: LOG_EVENTS.datadirNotWritable, dataDir, err: error },
        'data directory not writable',
      );
      throw error;
    }
  }
}

@Global()
@Module({})
export class DatabaseModule {
  static forRoot(migrationsFolder: string): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: MIGRATIONS_FOLDER, useValue: migrationsFolder }, DatabaseService],
      exports: [DatabaseService, MIGRATIONS_FOLDER],
    };
  }
}
