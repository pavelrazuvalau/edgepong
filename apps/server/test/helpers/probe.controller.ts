import { Body, Controller, Get, Module, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../src/platform/http/app-error.js';
import { ZodValidationPipe } from '../../src/platform/http/zod-validation.pipe.js';

const EchoBody = z.object({ name: z.string().min(1) });
type EchoBody = z.infer<typeof EchoBody>;

/** Test-only endpoints (registered via `extraModules`, never part of the production app). */
@Controller('api/__probe')
export class ProbeController {
  @Post('echo')
  echo(@Body(new ZodValidationPipe(EchoBody)) body: EchoBody): EchoBody {
    return body;
  }

  @Get('boom')
  boom(): never {
    throw new Error('sensitive internal detail', { cause: new Error('root cause detail') });
  }

  @Get('rejected')
  rejected(): never {
    throw new AppError('RATE_LIMITED', 'Slow down', 429);
  }

  @Get('ip')
  ip(@Req() req: FastifyRequest): { ip: string } {
    return { ip: req.ip };
  }

  @Get('ok')
  ok(): { ok: true } {
    return { ok: true };
  }
}

@Module({ controllers: [ProbeController] })
export class ProbeModule {}
