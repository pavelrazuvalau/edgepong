import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { PinoLogger } from 'nestjs-pino';
import { LOG_EVENTS } from '../platform/observability/log-events.js';
import type { AppConfig } from '../platform/config/config.schema.js';

/** The single startup path (main.ts and tests). Resolves to the bound address. */
export async function listen(
  app: NestFastifyApplication,
  config: AppConfig,
  port: number = config.port,
  host = '0.0.0.0',
): Promise<string> {
  await app.listen({ port, host });
  const address = await app.getUrl();
  (await app.resolve(PinoLogger)).logger.info(
    {
      event: LOG_EVENTS.serverStarted,
      node: process.version,
      config: {
        publicOrigin: config.publicOrigin,
        port: Number(new URL(address).port),
        dataDir: config.dataDir,
        logLevel: config.logLevel,
        trustProxyCount: config.trustProxy.length,
      },
    },
    'server started',
  );
  return address;
}
