import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const UI_DIR = import.meta.dirname;
const tokensCss = readFileSync(join(UI_DIR, 'tokens.css'), 'utf8');

// Spec §4.1 — the exact values.
const COLOURS: ReadonlyArray<readonly [string, string]> = [
  ['table-deep', '#16375F'],
  ['table', '#1F4E8C'],
  ['line', '#F5F7FA'],
  ['ball', '#FF8A1F'],
  ['on-ball', '#1A1205'],
  ['page', '#E8EEF6'],
  ['ink', '#13243A'],
  ['rule', '#CBD6E4'],
  ['up', '#1B7F4B'],
  ['down', '#B4372B'],
  ['up-dark', '#7CDB9F'],
  ['down-dark', '#FF9C8F'],
  ['card-yellow', '#F2C300'],
  ['card-red', '#D32F2F'],
];

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith('.tsx') && !name.endsWith('.spec.tsx') ? [path] : [];
  });
}

// #abc / #aabbcc / #aabbccdd, but not an id or fragment such as #main (not all hex digits, or not 3/4/6/8 long).
const hasRawHex = (source: string): boolean =>
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/.test(source);

describe('design tokens (spec §4.1-§4.3)', () => {
  it.each(COLOURS)('colour %s is %s', (name, hex) => {
    const match = new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`).exec(tokensCss);
    expect(match, `--color-${name} is declared`).not.toBeNull();
    expect(match?.[1]?.toUpperCase()).toBe(hex);
  });

  it('declares no colour beyond the spec', () => {
    const declared = [...tokensCss.matchAll(/--color-([a-z-]+):/g)].map((m) => m[1]);
    expect(declared.sort()).toEqual(COLOURS.map(([name]) => name).sort());
  });

  it('declares the fonts, radii and type steps', () => {
    expect(tokensCss).toMatch(/--font-display:\s*'Fira Sans Condensed'/);
    expect(tokensCss).toMatch(/--font-text:\s*'Fira Sans'/);
    expect(tokensCss).toMatch(/--radius-control:\s*4px/);
    expect(tokensCss).toMatch(/--radius-card:\s*6px/);
    expect(tokensCss).toMatch(/--radius-sheet:\s*14px/);
    expect(tokensCss).toMatch(/--text-caption:\s*0\.6875rem/);
    expect(tokensCss).toMatch(/--text-score:\s*6rem/);
  });

  it('keeps raw hex colours out of shared/ui components (colours only via tokens)', () => {
    const offenders = tsxFiles(UI_DIR).filter((f) => hasRawHex(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the raw-hex detector finds hex colours and ignores ids and fragments', () => {
    expect(hasRawHex('const c = "#16375F";')).toBe(true);
    expect(hasRawHex("fill='#fff'")).toBe(true);
    expect(hasRawHex('<a href="#main">x</a>')).toBe(false);
    expect(hasRawHex('text-ink bg-table-deep')).toBe(false);
  });
});
