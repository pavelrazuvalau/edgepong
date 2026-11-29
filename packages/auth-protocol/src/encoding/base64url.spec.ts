import { describe, expect, it } from 'vitest';
import { decodeBase64Url, encodeBase64Url } from './base64url.js';

const bytesOf = (ascii: string): Uint8Array =>
  Uint8Array.from(Array.from(ascii, (c) => c.charCodeAt(0)));

describe('encodeBase64Url', () => {
  it.each([
    ['', ''],
    ['f', 'Zg'],
    ['fo', 'Zm8'],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg'],
    ['fooba', 'Zm9vYmE'],
    ['foobar', 'Zm9vYmFy'],
  ])('encodes RFC 4648 vector %j', (input, expected) => {
    expect(encodeBase64Url(bytesOf(input))).toBe(expected);
  });

  it('uses the URL alphabet without padding', () => {
    expect(encodeBase64Url(Uint8Array.from([0xfb, 0xff]))).toBe('-_8');
  });
});

describe('decodeBase64Url', () => {
  it.each(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'])('decodes vector %j', (ascii) => {
    const result = decodeBase64Url(encodeBase64Url(bytesOf(ascii)));
    expect(result).toEqual({ ok: true, value: bytesOf(ascii) });
  });

  it.each([
    ['Zg', 'f'],
    ['Zm8', 'fo'],
    ['Zm9v', 'foo'],
    ['Zm9vYg', 'foob'],
    ['Zm9vYmE', 'fooba'],
    ['Zm9vYmFy', 'foobar'],
  ])('decodes literal RFC 4648 string %s', (text, ascii) => {
    expect(decodeBase64Url(text)).toEqual({ ok: true, value: bytesOf(ascii) });
  });

  it('decodes -_8', () => {
    expect(decodeBase64Url('-_8')).toEqual({ ok: true, value: Uint8Array.from([0xfb, 0xff]) });
  });

  it('round-trips all 256 byte values', () => {
    const all = Uint8Array.from(Array.from({ length: 256 }, (_, i) => i));
    expect(decodeBase64Url(encodeBase64Url(all))).toEqual({ ok: true, value: all });
  });

  it.each([
    ['plus', 'ab+d'],
    ['slash', 'ab/d'],
    ['padding', 'Zg=='],
    ['space', 'Zm 9v'],
    ['newline', 'Zm9v\n'],
    ['length 1 mod 4', 'Zm9vY'],
    ['single char', 'A'],
    ['non-zero trailing bits (2 chars)', 'Zh'],
    ['non-zero trailing bits (3 chars)', 'Zm9'],
    ['non-ascii', 'Zm9é'],
  ])('rejects %s', (_name, text) => {
    expect(decodeBase64Url(text)).toEqual({ ok: false, error: 'INVALID_BASE64URL' });
  });
});
