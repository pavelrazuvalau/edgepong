import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog, GroupDef, ResolvedItem } from '../model/types';
import { CatalogTree } from './catalog-tree';
import {
  FakeIntersectionObserver,
  installFakeIntersectionObserver,
} from './fake-intersection-observer';
import { navigate } from './navigate';

vi.mock('./navigate', () => ({ navigate: vi.fn() }));

const CONTROLS: GroupDef = { slug: 'controls', title: 'Controls' };
const TABLE: GroupDef = { slug: 'table', title: 'Table' };

const item = (group: GroupDef, slug: string, title: string, keywords?: string[]): ResolvedItem => ({
  slug,
  title,
  group,
  ...(keywords ? { keywords } : {}),
  stories: [
    { id: `${slug}/default`, title: `${title} default`, surface: 'page', render: () => null },
  ],
});

const CATALOG: Catalog = {
  groups: [
    { def: CONTROLS, items: [item(CONTROLS, 'controls', 'Controls', ['stepper', 'Счёт'])] },
    {
      def: TABLE,
      items: [item(TABLE, 'court', 'Court'), item(TABLE, 'saving-ball', 'Saving ball')],
    },
  ],
  stories: [],
};

/** The tree beside a group page's sections, as the shell renders it. */
function renderTree(current?: { groupSlug: string; itemSlug?: string }) {
  return render(
    <>
      <CatalogTree catalog={CATALOG} {...(current ? { current } : {})} />
      <section id="court" />
      <section id="saving-ball" />
    </>,
  );
}

const search = () => screen.getByRole('searchbox', { name: 'Search the catalog' });
const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
const links = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href'));
const groupDetails = (title: string) =>
  screen.getByText(title, { selector: 'summary' }).parentElement;

beforeEach(installFakeIntersectionObserver);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(navigate).mockReset();
});

describe('CatalogTree', () => {
  it('lists every group as a disclosure, the current one open, its items as links', () => {
    renderTree({ groupSlug: 'table' });
    expect(groupDetails('Table')).toHaveAttribute('open');
    expect(groupDetails('Controls')).not.toHaveAttribute('open');
    expect(links()).toEqual([
      '?group=controls#controls',
      '?group=table#court',
      '?group=table#saving-ball',
    ]);
  });

  it('filters to the matching item as you type, trimmed and case-insensitive', () => {
    renderTree({ groupSlug: 'table' });
    type(' Stepper ');
    expect(links()).toEqual(['?group=controls#controls']);
    expect(groupDetails('Controls')).toHaveAttribute('open');
    expect(screen.queryByText('Table', { selector: 'summary' })).toBeNull();
    type('счёт');
    expect(links()).toEqual(['?group=controls#controls']);
  });

  it('says when nothing matches', () => {
    renderTree();
    expect(screen.getByRole('status')).toHaveTextContent('');
    type('zzz');
    expect(links()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('No items match');
  });

  it('opens the first match on Enter', () => {
    renderTree();
    type('ball');
    fireEvent.keyDown(search(), { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('?group=table#saving-ball');
  });

  it('does nothing on Enter when nothing matches', () => {
    renderTree();
    type('zzz');
    fireEvent.keyDown(search(), { key: 'Enter' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('clears the search on Escape and keeps focus in it', () => {
    renderTree();
    type('zzz');
    search().focus();
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(search()).toHaveValue('');
    expect(search()).toHaveFocus();
    expect(links()).toHaveLength(3);
  });

  it('focuses the search on "/"', () => {
    renderTree();
    fireEvent.keyDown(document.body, { key: '/' });
    expect(search()).toHaveFocus();
  });

  it('marks the item in view of the current group', () => {
    renderTree({ groupSlug: 'table', itemSlug: 'court' });
    const table = within(groupDetails('Table') ?? document.body);
    expect(table.getByRole('link', { name: 'Court' })).toHaveAttribute('aria-current', 'location');
    const band = FakeIntersectionObserver.instances.find((o) => o.options.rootMargin);
    band?.report({ 'saving-ball': true });
    expect(table.getByRole('link', { name: 'Saving ball' })).toHaveAttribute(
      'aria-current',
      'location',
    );
    expect(table.getByRole('link', { name: 'Court' })).not.toHaveAttribute('aria-current');
  });

  it('marks nothing outside a group page', () => {
    renderTree();
    expect(screen.queryAllByRole('link').filter((a) => a.hasAttribute('aria-current'))).toEqual([]);
  });
});
