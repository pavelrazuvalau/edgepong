import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setMediaMatches } from '../../test-utils/match-media';
import type { Catalog, GroupDef } from '../model/types';
import { CatalogShell } from './catalog-shell';

const COLUMN = '(width >= 820px)';
const TABLE: GroupDef = { slug: 'table', title: 'Table' };
const CATALOG: Catalog = { groups: [{ def: TABLE, items: [] }], stories: [] };

function renderShell(props: { current?: { groupSlug: string }; withNav?: boolean } = {}) {
  const nav = (
    <>
      <a href="?group=table#court">Court</a>
      <button type="button">Clear search</button>
    </>
  );
  return render(
    <CatalogShell
      catalog={CATALOG}
      {...(props.current ? { current: props.current } : {})}
      {...(props.withNav === false ? {} : { nav })}
    >
      <p>Content</p>
    </CatalogShell>,
  );
}

const menu = () =>
  within(screen.getByRole('navigation', { name: 'Catalog' }))
    .getByText('Menu')
    .closest('details') as HTMLDetailsElement;

describe('CatalogShell', () => {
  it('links home, and names the current group as the current page', () => {
    renderShell({ current: { groupSlug: 'table' } });
    expect(screen.getByRole('link', { name: 'EdgePong catalog' })).toHaveAttribute('href', '?');
    expect(screen.getByRole('link', { name: 'Table' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('main')).toHaveTextContent('Content');
  });

  it('on the home map names no group', () => {
    renderShell();
    expect(screen.queryByRole('link', { name: 'Table' })).toBeNull();
  });

  it('without a nav has no Catalog navigation and the content spans the row', () => {
    renderShell({ withNav: false });
    expect(screen.queryByRole('navigation', { name: 'Catalog' })).toBeNull();
    expect(screen.getByRole('main')).toHaveClass('col-span-full');
  });

  it('below 820 px folds the tree into Menu, and a link chosen in it folds it again', () => {
    renderShell();
    expect(menu().open).toBe(false);
    menu().open = true;
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(menu().open).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Court' }));
    expect(menu().open).toBe(false);
  });

  it('from 820 px the tree is open and stays open when a link is chosen', () => {
    setMediaMatches(COLUMN, true);
    renderShell();
    expect(menu().open).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Court' }));
    expect(menu().open).toBe(true);
  });

  it('opens or folds the tree when the width crosses 820 px', () => {
    renderShell();
    expect(menu().open).toBe(false);
    act(() => setMediaMatches(COLUMN, true));
    expect(menu().open).toBe(true);
    act(() => setMediaMatches(COLUMN, false));
    expect(menu().open).toBe(false);
  });
});
