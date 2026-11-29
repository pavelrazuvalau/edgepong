/** One trace id per user action (docs/07 §3); matches `TraceId` from @edgepong/contracts. */
export function newTraceId(): string {
  return `t_${crypto.randomUUID()}`;
}
