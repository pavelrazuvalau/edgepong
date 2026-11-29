import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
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
  logs: () => Record<string, unknown>[];
  close(): Promise<void>;
}

export async function startTestApp(
  overrides: Partial<AppConfig> = {},
  options: CreateAppOptions = {},
): Promise<TestApp> {
  const config = testConfig(overrides);
  let buffer = '';
  const logStream = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      buffer += chunk.toString();
      callback();
    },
  });
  const app = await createApp(config, { logStream, ...options });
  const address = await listen(app, config, 0, '127.0.0.1');
  return {
    app,
    address,
    logs: () =>
      buffer
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line) as Record<string, unknown>),
    close: async () => {
      await app.close();
      await rm(config.dataDir, { recursive: true, force: true });
    },
  };
}
