import { describe, expect, it } from 'vitest';
import { parseLogLines } from './log-lines.js';

describe('parseLogLines', () => {
  it('parses one object per line', () => {
    expect(parseLogLines('{"a":1}\n{"b":"x"}\n')).toEqual([{ a: 1 }, { b: 'x' }]);
  });

  it('skips blank lines and returns [] for empty output', () => {
    expect(parseLogLines('')).toEqual([]);
    expect(parseLogLines('\n  \n{"a":1}\n\n')).toEqual([{ a: 1 }]);
  });

  it('throws on a line that is not JSON, naming the line', () => {
    expect(() => parseLogLines('{"a":1}\nnot json\n')).toThrow(
      'log line is not valid JSON: not json',
    );
  });

  it('keeps an embedded newline escaped inside a string as one line', () => {
    expect(parseLogLines('{"msg":"a\\nb"}\n')).toEqual([{ msg: 'a\nb' }]);
  });
});
