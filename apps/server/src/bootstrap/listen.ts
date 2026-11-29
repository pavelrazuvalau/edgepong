import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { AppConfig } from '../platform/config/config.schema.js';

/** The single startup path (main.ts and tests). Resolves to the bound address. */
export async function listen(
  app: NestFastifyApplication,
  config: AppConfig,
  port: number = config.port,
  host = '0.0.0.0',
): Promise<string> {
  await app.listen({ port, host });
  return app.getUrl();
}
