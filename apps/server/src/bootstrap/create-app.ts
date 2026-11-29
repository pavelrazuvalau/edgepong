import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance } from 'fastify';
import { Logger, PinoLogger } from 'nestjs-pino';
import { AppModule } from '../app.module.js';
import type { AppConfig } from '../platform/config/config.schema.js';
import type { StatFs } from '../platform/health/disk-space.check.js';
import type { ReadinessCheck } from '../platform/health/readiness-check.js';
import { registerSecurityHeaders } from '../platform/http/security-headers.js';
import { FrameworkQuietLogger } from '../platform/observability/framework-logger.js';
import { registerCorrelation } from '../platform/observability/correlation.middleware.js';
import { registerStatic } from '../platform/static/static-routes.js';
import { defaultMigrationsFolder, defaultWebRoot } from './paths.js';

export interface CreateAppOptions {
  /** Directory of the built web client (default: see paths.ts). */
  webRoot?: string;
  /** Destination of the JSON log lines (default: stdout). */
  logStream?: NodeJS.WritableStream;
  /** Test-only controllers/modules added to the app. */
  extraModules?: Type[];
  /** Test-only: replaces the default /readyz checks. */
  readinessChecks?: readonly ReadinessCheck[];
  /** Test-only: replaces the disk-space probe of the default /readyz checks. */
  statfs?: StatFs;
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
      statfs: options.statfs,
    }),
    adapter,
    { bufferLogs: true },
  );
  app.useLogger(new FrameworkQuietLogger(app.get(Logger)));
  const { logger } = await app.resolve(PinoLogger);
  registerCorrelation(adapter.getInstance(), logger);
  registerSecurityHeaders(adapter.getInstance(), config);
  // before init(): Nest installs its not-found handler there, and ours has to wrap it
  const nestSetNotFound = adapter.setNotFoundHandler.bind(adapter);
  await registerStatic(
    adapter.getInstance(),
    (wrap) => {
      // Nest calls setNotFoundHandler(handler, globalPrefix); the typed signature omits the prefix
      adapter.setNotFoundHandler = (...args: unknown[]) => {
        const [handler, ...rest] = args as [Parameters<typeof wrap>[0], ...unknown[]];
        return (nestSetNotFound as (...a: unknown[]) => FastifyInstance)(wrap(handler), ...rest);
      };
    },
    options.webRoot ?? defaultWebRoot(),
    logger,
  );
  try {
    // runs onModuleInit (data dir check, migrations) so a broken data dir fails startup, not listen
    await app.init();
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
  return app;
}
