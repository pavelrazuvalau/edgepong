import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Thrown by ZodValidationPipe; the exception filter maps it to 400 VALIDATION_FAILED. */
export class ZodValidationException extends Error {
  constructor(readonly issues: readonly z.core.$ZodIssue[]) {
    super('Request validation failed');
    this.name = 'ZodValidationException';
  }
}

/** Validates (and strips/coerces per the schema) one handler argument; DTO schemas live in @edgepong/contracts. */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new ZodValidationException(result.error.issues);
    return result.data;
  }
}
