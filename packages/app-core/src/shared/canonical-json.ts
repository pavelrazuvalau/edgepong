/**
 * JSON with object keys sorted at every depth (code-unit order), so equal values give equal strings whatever
 * the key order they were built or stored with. For plain JSON data only (no `Date`, `Map`, cycles).
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
      : v,
  );
}
