export type DomainErrorDetails = Readonly<Record<string, string | number | boolean>>;

export interface DomainError<Code extends string> {
  readonly code: Code;
  readonly details?: DomainErrorDetails;
}

export function domainError<Code extends string>(
  code: Code,
  details?: DomainErrorDetails,
): DomainError<Code> {
  return details === undefined ? { code } : { code, details };
}
