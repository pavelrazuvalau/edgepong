import { describe, expect, it } from 'vitest';
import { classifyUnknownPath } from './static-routes.js';

describe('classifyUnknownPath', () => {
  it.each([
    ['GET', '/api', 'api'],
    ['GET', '/api/x?y=1', 'api'],
    ['GET', '/API/x', 'api'],
    ['GET', '/%61pi/x', 'api'],
    ['GET', '//api/x', 'api'],
    ['GET', '/apix', 'index'],
    ['POST', '/admin', 'api'],
    ['GET', '/assets/a.js', 'asset'],
    ['GET', '/display/table/1', 'display'],
    ['HEAD', '/admin', 'index'],
  ])('%s %s -> %s', (method, url, expected) => {
    expect(classifyUnknownPath(method, url)).toBe(expected);
  });

  it('treats an invalid percent-encoding as a client route, without throwing', () => {
    expect(classifyUnknownPath('GET', '/admin/%E0%A4%A')).toBe('index');
  });
});
