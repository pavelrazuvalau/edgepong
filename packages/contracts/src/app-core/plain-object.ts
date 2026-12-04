import { z } from 'zod';

/**
 * An input the domain judges (rules, Elo parameters): only "is a plain object" is checked here, so a bad value
 * is a domain code with `details.field` (`RULES_INVALID`, `RATING_PARAMS_INVALID`) and not `VALIDATION_FAILED`.
 */
export const plainObject = <T>() =>
  z.custom<T>((v) => typeof v === 'object' && v !== null && !Array.isArray(v), {
    message: 'expected an object',
  });
