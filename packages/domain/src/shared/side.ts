export type Side = 'A' | 'B';

export function other(side: Side): Side {
  return side === 'A' ? 'B' : 'A';
}
