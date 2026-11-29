import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../app.module.js';
import type { AppConfig } from '../platform/config/config.schema.js';

export interface CreateAppOptions {
  /** Directory of the built web client (default: see paths.ts). */
  webRoot?: string;
  /** Destination of the JSON log lines (default: stdout). */
  logStream?: NodeJS.WritableStream;
  /** Test-only controllers/modules added to the app. */
  extraModules?: Type[];
}

export async function createApp(
  config: AppConfig,
  options: CreateAppOptions = {},
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    trustProxy: config.trustProxy.length ? [...config.trustProxy] : false,
  });
  return NestFactory.create<NestFastifyApplication>(
    AppModule.register(config, options.extraModules),
    adapter,
    { logger: ['error', 'warn'] },
  );
}
