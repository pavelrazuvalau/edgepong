import type { IncomingMessage } from 'node:http';
import { WsAdapter } from '@nestjs/platform-ws';
import type { AppConfig } from '../config/config.schema.js';
import { LOG_EVENTS } from '../observability/log-events.js';
import { isAllowedOrigin, originForLog } from './allowed-origins.js';

/** Largest accepted frame; bigger ones close the connection with 1009. */
export const WS_MAX_PAYLOAD = 64 * 1024;

/** The slice of a pino logger the adapter needs. */
export interface WarnLogger {
  warn(obj: object, msg: string): void;
}

type CreateOptions = NonNullable<Parameters<WsAdapter['create']>[1]>;

/** Rejects upgrades from foreign origins (HTTP 403) and caps the frame size on every gateway. */
export class OriginCheckingWsAdapter extends WsAdapter {
  constructor(
    app: object,
    private readonly config: AppConfig,
    private readonly log: WarnLogger,
  ) {
    super(app, { maxPayload: WS_MAX_PAYLOAD });
  }

  override create(port: number, options: CreateOptions = {}): unknown {
    return super.create(port, {
      ...options,
      maxPayload: WS_MAX_PAYLOAD,
      // callback form: a bare `false` would be answered 401, a foreign origin is 403
      verifyClient: (
        info: { origin?: string; req: IncomingMessage },
        done: (verdict: boolean, code?: number, message?: string) => void,
      ): void => {
        const origin = info.origin ?? info.req.headers.origin;
        if (isAllowedOrigin(origin, this.config)) {
          done(true);
          return;
        }
        this.log.warn(
          { event: LOG_EVENTS.wsUpgradeRejected, origin: originForLog(origin ?? '') },
          'ws upgrade rejected: origin not allowed',
        );
        done(false, 403, 'Forbidden');
      },
    });
  }
}
