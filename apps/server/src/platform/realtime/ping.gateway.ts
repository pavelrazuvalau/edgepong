import type { ErrorCode } from '@edgepong/contracts';
import { PingMessage, WsEnvelope, type PongMessage } from '@edgepong/contracts';
import type { OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { WebSocketGateway } from '@nestjs/websockets';
import { PinoLogger } from 'nestjs-pino';
import type { RawData, WebSocket } from 'ws';
import { runWithCorrelation } from '../observability/correlation-context.js';
import { newConnectionId, newRequestId } from '../observability/ids.js';
import { LOG_EVENTS } from '../observability/log-events.js';

/** Phase 2 skeleton endpoint: `/ws` answers `ping` with `pong`; channels arrive in Phase 6 (docs/05). */
@WebSocketGateway({ path: '/ws' })
export class PingGateway implements OnGatewayConnection<WebSocket>, OnGatewayDisconnect<WebSocket> {
  private readonly connIds = new WeakMap<WebSocket, string>();

  constructor(private readonly pino: PinoLogger) {}

  handleConnection(client: WebSocket): void {
    const connId = newConnectionId();
    this.connIds.set(client, connId);
    this.inContext(connId, () =>
      this.pino.logger.debug({ event: LOG_EVENTS.wsConnected }, 'ws connected'),
    );
    client.on('message', (data) => this.inContext(connId, () => this.guarded(client, data)));
  }

  handleDisconnect(client: WebSocket): void {
    const connId = this.connIds.get(client);
    if (connId === undefined) return;
    this.inContext(connId, () =>
      this.pino.logger.debug({ event: LOG_EVENTS.wsDisconnected }, 'ws disconnected'),
    );
  }

  private inContext(connId: string, fn: () => void): void {
    runWithCorrelation({ reqId: newRequestId(), connId }, fn);
  }

  /** A throwing handler must not take the process down: log it and close the socket with 1011. */
  private guarded(client: WebSocket, data: RawData): void {
    try {
      this.onMessage(client, data);
    } catch (err) {
      this.pino.logger.error(
        { event: LOG_EVENTS.wsHandlerFailed, errorCode: 'INTERNAL_ERROR' satisfies ErrorCode, err },
        'ws message handler failed',
      );
      client.close(1011, 'internal error');
    }
  }

  private onMessage(client: WebSocket, data: RawData): void {
    const envelope = this.parse(data);
    if (envelope === undefined) return;
    const ping = PingMessage.safeParse(envelope);
    if (!ping.success) {
      this.reject('unsupported message type');
      return;
    }
    const pong: PongMessage = {
      v: 1,
      type: 'pong',
      ...(ping.data.id === undefined ? {} : { id: ping.data.id }),
    };
    client.send(JSON.stringify(pong));
  }

  private parse(data: RawData): WsEnvelope | undefined {
    let json: unknown;
    try {
      json = JSON.parse(rawToString(data));
    } catch {
      this.reject('message is not valid JSON');
      return undefined;
    }
    const envelope = WsEnvelope.safeParse(json);
    if (!envelope.success) {
      this.reject('message is not a valid envelope');
      return undefined;
    }
    return envelope.data;
  }

  private reject(reason: string): void {
    this.pino.logger.warn(
      { event: LOG_EVENTS.wsMessageRejected, errorCode: 'VALIDATION_FAILED' satisfies ErrorCode },
      `ws message rejected: ${reason}`,
    );
  }
}

function rawToString(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(new Uint8Array(data)).toString('utf8');
}
