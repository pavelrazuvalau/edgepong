import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Brand } from './brand.js';

type A = Brand<string, 'A'>;
type B = Brand<string, 'B'>;

describe('Brand', () => {
  it('is not assignable between different names', () => {
    const a = 'x' as A;
    // @ts-expect-error A is not assignable to B
    const b: B = a;
    expect(b).toBe('x');
    expectTypeOf<A>().not.toEqualTypeOf<B>();
  });

  it('is not assignable from the raw type', () => {
    // @ts-expect-error plain string is not a branded string
    const a: A = 'x';
    expect(a).toBe('x');
  });

  it('is assignable to its base type', () => {
    expectTypeOf<A>().toExtend<string>();
  });
});
