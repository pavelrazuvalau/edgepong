import { describe, expect, expectTypeOf, it } from 'vitest';
import { err, ok, type Result } from './result.js';

describe('Result', () => {
  it('ok wraps a value', () => {
    expect(ok(5)).toEqual({ ok: true, value: 5 });
  });

  it('err wraps an error', () => {
    expect(err('E')).toEqual({ ok: false, error: 'E' });
  });

  it('narrows on the ok discriminant', () => {
    const r = ok(1) as Result<number, string>;
    if (r.ok) {
      expectTypeOf(r.value).toEqualTypeOf<number>();
    } else {
      expectTypeOf(r.error).toEqualTypeOf<string>();
    }
    expect(r.ok).toBe(true);
  });

  it('narrows the failure branch', () => {
    const r = err('boom') as Result<number, string>;
    expect(r.ok ? undefined : r.error).toBe('boom');
  });

  it('ok and err are assignable to a wider Result', () => {
    expectTypeOf(ok(1)).toExtend<Result<number, string>>();
    expectTypeOf(err('x')).toExtend<Result<number, string>>();
  });
});
