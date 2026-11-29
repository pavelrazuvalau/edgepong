import type { CheckResult, HealthResponse, ReadyResponse } from '@edgepong/contracts';
import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { PinoLogger } from 'nestjs-pino';
import { APP_CONFIG } from '../config/app-config.token.js';
import type { AppConfig } from '../config/config.schema.js';
import { LOG_EVENTS } from '../observability/log-events.js';
import { READINESS_CHECKS, type ReadinessCheck } from './readiness-check.js';

/** Root-level probes, outside `/api`; trailing slashes are ignored by the Fastify router (create-app.ts). */
@Controller()
export class HealthController {
  /** Last reported state, so only transitions are logged (probes arrive every few seconds). */
  private wasReady = true;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(READINESS_CHECKS) private readonly checks: readonly ReadinessCheck[],
    private readonly logger: PinoLogger,
  ) {}

  @Get('healthz')
  healthz(): HealthResponse {
    return { status: 'ok', version: this.config.appVersion, commit: this.config.appCommit };
  }

  @Get('readyz')
  async readyz(@Res({ passthrough: true }) reply: FastifyReply): Promise<ReadyResponse> {
    const results = await Promise.all(
      this.checks.map(async (c) => [c.name, await run(c)] as const),
    );
    const checks = Object.fromEntries(results) as ReadyResponse['checks'];
    const failed = results.filter(([, r]) => r.status === 'fail').map(([name]) => name);
    if (failed.length === 0) {
      if (!this.wasReady) {
        this.logger.logger.info({ event: LOG_EVENTS.readinessRecovered }, 'readiness recovered');
      }
      this.wasReady = true;
      return { status: 'ready', checks };
    }
    if (this.wasReady) {
      this.logger.logger.warn(
        { event: LOG_EVENTS.readinessFailed, failed },
        'readiness check failed',
      );
    }
    this.wasReady = false;
    void reply.status(503);
    return { status: 'not-ready', checks };
  }
}

async function run(check: ReadinessCheck): Promise<CheckResult> {
  try {
    return await check.run();
  } catch {
    // the error may carry paths or internals; the check's own `run` is expected to describe failures
    return { status: 'fail', detail: 'check failed unexpectedly' };
  }
}
