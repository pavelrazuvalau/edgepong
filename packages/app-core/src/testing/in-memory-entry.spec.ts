import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE_JSON = resolve(SRC, '..', 'package.json');
const ENTRY = resolve(SRC, 'testing', 'in-memory-store.ts');

/** Import specifiers of a source file (static `import … from` / `export … from`). */
function specifiersOf(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/(?:import|export)\s[^;]*?from\s+'([^']+)'/g)].map((m) => m[1] ?? '');
}

/** Every module the entry loads, walked over relative imports; bare specifiers are collected, not followed. */
function moduleGraph(entry: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string): void => {
    if (files.has(file)) return;
    files.add(file);
    for (const spec of specifiersOf(file)) {
      if (spec.startsWith('.')) visit(resolve(dirname(file), spec.replace(/\.js$/, '.ts')));
      else packages.add(spec);
    }
  };
  visit(entry);
  return { files, packages };
}

describe('the "./in-memory" entry', () => {
  it('is exported from the built in-memory store', () => {
    const pkg = JSON.parse(readFileSync(PACKAGE_JSON, 'utf8')) as {
      exports: Record<string, unknown>;
    };
    expect(pkg.exports['./in-memory']).toEqual({
      types: './dist/testing/in-memory-store.d.ts',
      default: './dist/testing/in-memory-store.js',
    });
  });

  it('loads no test runner', () => {
    const { files, packages } = moduleGraph(ENTRY);
    expect(files.size).toBeGreaterThan(1);
    expect([...packages].filter((p) => p === 'vitest' || p.startsWith('vitest/'))).toEqual([]);
    const allowed = /^(?:@edgepong\/(?:domain|contracts)(?:\/[a-z]+)?|zod)$/;
    expect([...packages].filter((p) => !allowed.test(p))).toEqual([]);
  });
});
