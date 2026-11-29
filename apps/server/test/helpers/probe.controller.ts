import {
  Body,
  Controller,
  Get,
  MethodNotAllowedException,
  Module,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AppError } from '../../src/shared/errors/app-error.js';

class EchoDto extends createZodDto(z.object({ name: z.string().min(1) })) {}

/** Test-only endpoints (registered via `extraModules`, never part of the production app). */
@Controller('api/__probe')
export class ProbeController {
  @Post('echo')
  echo(@Body() body: EchoDto): { name: string } {
    return { name: body.name };
  }

  @Get('boom')
  boom(): never {
    throw new Error('sensitive internal detail', { cause: new Error('root cause detail') });
  }

  @Get('rejected')
  rejected(): never {
    throw new AppError('RATE_LIMITED', 'Slow down', 429);
  }

  @Get('unavailable')
  unavailable(): never {
    throw new ServiceUnavailableException('db down: secret detail');
  }

  @Get('method')
  method(): never {
    throw new MethodNotAllowedException();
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
