import { z } from 'zod';
import { WsEnvelope } from './envelope.js';

export const PingMessage = WsEnvelope.extend({ type: z.literal('ping') });
export type PingMessage = z.infer<typeof PingMessage>;

export const PongMessage = WsEnvelope.extend({ type: z.literal('pong') });
export type PongMessage = z.infer<typeof PongMessage>;
