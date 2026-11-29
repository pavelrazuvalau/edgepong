const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const REVERSE: ReadonlyMap<string, number> = new Map(
  Array.from(ALPHABET, (char, index) => [char, index] as const),
);

export type DecodeBase64UrlResult =
  { ok: true; value: Uint8Array } | { ok: false; error: 'INVALID_BASE64URL' };

const INVALID: DecodeBase64UrlResult = { ok: false, error: 'INVALID_BASE64URL' };

/** RFC 4648 §5 base64url without padding. */
export function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    // Casts are safe: i < bytes.length, and the loop bounds guard the indices.
    const b0 = bytes[i] as number;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const chunk = (b0 << 16) | (b1 << 8) | b2;
    const remaining = bytes.length - i;
    out += ALPHABET.charAt((chunk >> 18) & 63) + ALPHABET.charAt((chunk >> 12) & 63);
    if (remaining > 1) out += ALPHABET.charAt((chunk >> 6) & 63);
    if (remaining > 2) out += ALPHABET.charAt(chunk & 63);
  }
  return out;
}

/** Strict decoder: URL alphabet only, no padding, no whitespace. */
export function decodeBase64Url(text: string): DecodeBase64UrlResult {
  if (text.length % 4 === 1) return INVALID;
  const values: number[] = [];
  for (const char of text) {
    const value = REVERSE.get(char);
    if (value === undefined) return INVALID;
    values.push(value);
  }
  // Canonical form: unused low bits of a partial last group must be zero.
  const last = values[values.length - 1] as number; // safe: undefined only if empty, then the mask is unused
  const unusedMask = text.length % 4 === 2 ? 15 : text.length % 4 === 3 ? 3 : 0;
  if ((last & unusedMask) !== 0) return INVALID;
  const out = new Uint8Array(Math.floor((values.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < values.length; i += 4) {
    const chunk =
      // Casts are safe: i < values.length and length % 4 !== 1 guarantees i + 1 exists.
      ((values[i] as number) << 18) |
      ((values[i + 1] as number) << 12) |
      ((values[i + 2] ?? 0) << 6) |
      (values[i + 3] ?? 0);
    const remaining = values.length - i;
    out[o++] = (chunk >> 16) & 255;
    if (remaining > 2) out[o++] = (chunk >> 8) & 255;
    if (remaining > 3) out[o++] = chunk & 255;
  }
  return { ok: true, value: out };
}
