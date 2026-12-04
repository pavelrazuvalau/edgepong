export type DomainErrorDetails = Readonly<Record<string, string | number | boolean>>;

/**
 * An expected domain failure. `D` types `details`:
 * - the default (`DomainErrorDetails`) keeps the untyped, optional record;
 * - a specific shape makes `details` required and typed;
 * - `undefined` means the code carries no details.
 */
export type DomainError<Code extends string, D = DomainErrorDetails> = {
  readonly code: Code;
} & ([D] extends [undefined]
  ? unknown
  : DomainErrorDetails extends D
    ? { readonly details?: D }
    : { readonly details: D });

/** One `DomainError` per code of the details map `M` (`M[code]` is `undefined` for codes without details). */
export type DomainErrorOf<M> = {
  [C in keyof M & string]: DomainError<C, M[C]>;
}[keyof M & string];

export function domainError<Code extends string>(code: Code): DomainError<Code, undefined>;
export function domainError<Code extends string, D extends DomainErrorDetails>(
  code: Code,
  details: D,
): DomainError<Code, D>;
export function domainError<Code extends string>(
  code: Code,
  details?: DomainErrorDetails,
): DomainError<Code> {
  return details === undefined ? { code } : { code, details };
}
