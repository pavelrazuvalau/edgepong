import { Controller } from '@nestjs/common';
import { createA } from '../application/create-a.command.js';
import type { ErrorCode } from '@edgepong/contracts';
export const controller = { Controller, createA } as unknown as ErrorCode;
