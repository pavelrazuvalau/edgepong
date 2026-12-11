import { describe, expect, it } from 'vitest';
import { buildCatalog } from './build-catalog';
import { parseRoute } from './parse-route';
import { GROUPS } from './groups';

const catalog = buildCatalog(
  {
    './stories/controls/segmented.stories.tsx': {
      item: {
        title: 'Segmented',
        stories: [{ id: 'controls/segmented', title: 'S', surface: 'page', render: () => null }],
      },
    },
  },
  GROUPS,
);

describe('parseRoute', () => {
  it('parses a story with a frame', () => {
    expect(parseRoute('?story=controls/page&frame=phone', '', catalog)).toEqual({
      kind: 'story',
      id: 'controls/page',
      frame: 'phone',
    });
  });
  it('parses a group with an item anchor', () => {
    expect(parseRoute('?group=controls', '#segmented', catalog)).toEqual({
      kind: 'group',
      group: GROUPS[1],
      itemSlug: 'segmented',
    });
  });
  it('parses a group without an anchor', () => {
    expect(parseRoute('?group=controls', '', catalog)).toEqual({ kind: 'group', group: GROUPS[1] });
  });
  it('reports an unknown group', () => {
    expect(parseRoute('?group=nope', '', catalog)).toEqual({ kind: 'home', notFound: 'nope' });
  });
  it('reports an unknown item', () => {
    expect(parseRoute('?group=controls', '#nope', catalog)).toEqual({
      kind: 'home',
      notFound: 'controls#nope',
    });
  });
  it('is home without params', () => {
    expect(parseRoute('', '', catalog)).toEqual({ kind: 'home' });
  });
});
