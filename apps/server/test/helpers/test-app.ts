import { mkdtempSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { resetPinoRoot } from './reset-pino-root.js';
import { parseLogLines, type LogLine } from './log-lines.js';
import { createApp, type CreateAppOptions } from '../../src/bootstrap/create-app.js';
import { listen } from '../../src/bootstrap/listen.js';
import type { AppConfig } from '../../src/platform/config/config.schema.js';

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    publicOrigin: 'http://localhost:3000',
    isHttps: false,
    trustProxy: [],
    dataDir: mkdtempSync(join(tmpdir(), 'edgepong-test-')),
    port: 0,
    logLevel: 'info',
    appVersion: '0.0.0+test',
    appCommit: 'test',
    ...overrides,
  };
}

export interface TestApp {
  app: NestFastifyApplication;
  address: string;
  /** Parsed JSON log lines written so far to the app's log stream. */
  logs: () => LogLine[];
  /** Resolves once `count` lines matching `predicate` have been logged (earlier lines count). */
  whenLogged: (predicate: (line: LogLine) => boolean, count?: number) => Promise<void>;
  close(): Promise<void>;
}

export async function startTestApp(
  overrides: Partial<AppConfig> = {},
  options: CreateAppOptions = {},
): Promise<TestApp> {
  const config = testConfig(overrides);
  let buffer = '';
  const watchers = new Set<() => void>();
  const logStream = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      buffer += chunk.toString();
      for (const check of [...watchers]) check();
      callback();
    },
  });
  const logs = () => parseLogLines(buffer);
  let app: NestFastifyApplication | undefined;
  try {
    await resetPinoRoot();
    app = await createApp(config, { logStream, ...options });
    const address = await listen(app, config, 0, '127.0.0.1');
    const started = app;
    return {
      app: started,
      address,
      logs,
      whenLogged: (predicate, count = 1) =>
        new Promise<void>((resolve) => {
          const check = () => {
            if (logs().filter(predicate).length < count) return;
            watchers.delete(check);
            resolve();
          };
          watchers.add(check);
          check();
        }),
      close: async () => {
        await started.close();
        await rm(config.dataDir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await app?.close().catch(() => undefined);
    rmSync(config.dataDir, { recursive: true, force: true });
    throw error;
  }
}
