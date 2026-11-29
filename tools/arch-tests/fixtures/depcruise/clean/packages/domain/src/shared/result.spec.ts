import { describe } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { Result } from './result.js';
export const t = [describe, randomUUID] as unknown as Result<number>;
