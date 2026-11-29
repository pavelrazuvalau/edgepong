import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger, PinoLogger } from 'nestjs-pino';
import { AppModule } from '../app.module.js';
import type { AppConfig } from '../platform/config/config.schema.js';
import type { ReadinessCheck } from '../platform/health/readiness-check.js';
import { registerSecurityHeaders } from '../platform/http/security-headers.js';
import { FrameworkQuietLogger } from '../platform/observability/framework-logger.js';
import { registerCorrelation } from '../platform/observability/correlation.middleware.js';
import { defaultMigrationsFolder } from './paths.js';

export interface CreateAppOptions {
  /** Directory of the built web client (default: see paths.ts). */
  webRoot?: string;
  /** Destination of the JSON log lines (default: stdout). */
  logStream?: NodeJS.WritableStream;
  /** Test-only controllers/modules added to the app. */
  extraModules?: Type[];
  /** Test-only: replaces the default /readyz checks. */
  readinessChecks?: readonly ReadinessCheck[];
}

export async function createApp(
  config: AppConfig,
  options: CreateAppOptions = {},
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    // probes and API behave the same with or without a trailing slash
    routerOptions: { ignoreTrailingSlash: true },
    trustProxy: config.trustProxy.length ? [...config.trustProxy] : false,
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(config, {
      migrationsFolder: defaultMigrationsFolder(),
      logStream: options.logStream,
      extraModules: options.extraModules,
      readinessChecks: options.readinessChecks,
    }),
    adapter,
    { bufferLogs: true },
  );
  app.useLogger(new FrameworkQuietLogger(app.get(Logger)));
  registerCorrelation(adapter.getInstance(), (await app.resolve(PinoLogger)).logger);
  registerSecurityHeaders(adapter.getInstance(), config);
  try {
    // runs onModuleInit (data dir check, migrations) so a broken data dir fails startup, not listen
    await app.init();
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
  return app;
}
