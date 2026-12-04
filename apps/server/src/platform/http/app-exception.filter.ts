import { TraceId, type ErrorResponse } from '@edgepong/contracts';
import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { PinoLogger } from 'nestjs-pino';
import type { z } from 'zod';
import { currentCorrelation } from '../observability/correlation-context.js';
import { LOG_EVENTS } from '../observability/log-events.js';
import { AppError } from '../../shared/errors/app-error.js';
import { ZodValidationException } from 'nestjs-zod';

const INTERNAL_MESSAGE = 'Internal error';

function statusOf(error: unknown): number | undefined {
  if (error instanceof HttpException) {
    const status = error.getStatus();
    return status >= 400 && status < 500 ? status : undefined;
  }
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const status = error.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) return status;
  }
  return undefined;
}

/** Maps any thrown value to an AppError; the original error is kept as `cause` for the log. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodValidationException) {
    return new AppError('VALIDATION_FAILED', 'Request validation failed', 400, { cause: error });
  }
  const status = statusOf(error);
  if (status === 404) return new AppError('NOT_FOUND', 'Not found', 404, { cause: error });
  if (status === 429)
    return new AppError('RATE_LIMITED', 'Too many requests', 429, { cause: error });
  if (status !== undefined) {
    // malformed JSON, 405, 413, 401/403 (own codes in Phase 7, identity): generic, keeps its status
    return new AppError('BAD_REQUEST', 'Bad request', status, { cause: error });
  }
  return new AppError('INTERNAL_ERROR', INTERNAL_MESSAGE, 500, { cause: error });
}

/** Names and codes of the failed fields only: submitted values may be secrets and are never logged. */
function issueSummary(error: AppError): { path: string; issue: string }[] | undefined {
  if (!(error.cause instanceof ZodValidationException)) return undefined;
  const zodError = error.cause.getZodError() as { issues?: readonly z.core.$ZodIssue[] };
  return (zodError.issues ?? []).map((issue) => ({
    path: issue.path.join('.'),
    issue: issue.code,
  }));
}

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const error = toAppError(exception);
    const traceId = TraceId.safeParse(currentCorrelation()?.traceId);
    const body: ErrorResponse = {
      error: {
        code: error.code,
        message: error.message,
        ...(traceId.success ? { traceId: traceId.data } : {}),
      },
    };
    this.log(error);
    host.switchToHttp().getResponse<FastifyReply>().status(error.status).send(body);
  }

  private log(error: AppError): void {
    // not `code`: that key is redacted on top-level log fields (it is secret-bearing elsewhere)
    const fields = { status: error.status, errorCode: error.code };
    if (error.status >= 500) {
      this.logger.logger.error(
        { event: LOG_EVENTS.requestFailed, ...fields, err: error },
        'request failed',
      );
      return;
    }
    const issues = issueSummary(error);
    this.logger.logger.warn(
      { event: LOG_EVENTS.requestRejected, ...fields, ...(issues ? { issues } : {}) },
      'request rejected',
    );
  }
}
