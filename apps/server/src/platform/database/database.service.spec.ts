import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../config/config.schema.js';
import { LOG_EVENTS } from '../observability/log-events.js';
import { DatabaseService } from './database.module.js';

describe('DatabaseService startup', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'edgepong-dbsvc-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('logs migration.failed at error with the error, then rethrows', async () => {
    const error = vi.fn();
    const logger = { logger: { error, info: vi.fn() } } as unknown as PinoLogger;
    // an empty folder is not a migrations folder: runMigrations throws
    const empty = join(dir, 'no-migrations');
    const service = new DatabaseService({ dataDir: join(dir, 'data') } as AppConfig, empty, logger);
    await expect(service.onModuleInit()).rejects.toThrow();
    expect(error).toHaveBeenCalledTimes(1);
    const [fields, message] = error.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields).toMatchObject({
      event: LOG_EVENTS.migrationFailed,
      err: expect.any(Error) as Error,
    });
    expect(message).toBe('migration failed');
    service.onModuleDestroy();
  });
});
