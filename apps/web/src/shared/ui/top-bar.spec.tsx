import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { TopBar } from './top-bar';

const leagues = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `l${i}`, label: `League ${i}` }));

// jsdom treats a closed popover as display:none, so the menu is queried with `hidden: true`.
const HIDDEN = { hidden: true } as const;

describe('TopBar', () => {
  it('shows the title as the page heading', () => {
    render(<TopBar title="Leaderboard" />);
    expect(screen.getByRole('heading', { name: 'Leaderboard' })).toBeInTheDocument();
  });

  it('has no switcher button and no menu for one league', () => {
    render(
      <TopBar
        title="Leaderboard"
        switcher={{ items: leagues(1), currentId: 'l0', onSelect: vi.fn() }}
      />,
    );
    expect(screen.getByText('League 0')).toBeInTheDocument();
    expect(screen.queryByRole('button', HIDDEN)).toBeNull();
    expect(screen.queryByRole('list', HIDDEN)).toBeNull();
  });

  it('lists the leagues and reports the selection', () => {
    const onSelect = vi.fn();
    render(
      <TopBar title="Leaderboard" switcher={{ items: leagues(3), currentId: 'l1', onSelect }} />,
    );
    expect(screen.getByRole('button', { name: 'Switch league: League 1' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'League 1', current: true, ...HIDDEN }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'League 2', ...HIDDEN }));
    expect(onSelect).toHaveBeenCalledWith('l2');
  });

  it('has no search for 8 leagues', () => {
    render(
      <TopBar title="T" switcher={{ items: leagues(8), currentId: 'l0', onSelect: vi.fn() }} />,
    );
    expect(screen.queryByRole('searchbox', HIDDEN)).toBeNull();
  });

  it('has a search that filters for more than 8 leagues', () => {
    render(
      <TopBar title="T" switcher={{ items: leagues(12), currentId: 'l0', onSelect: vi.fn() }} />,
    );
    const search = screen.getByRole('searchbox', HIDDEN);
    fireEvent.change(search, { target: { value: 'league 11' } });
    expect(screen.getByRole('button', { name: 'League 11', ...HIDDEN })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'League 2', ...HIDDEN })).toBeNull();
  });

  it('says so when the search matches nothing', () => {
    render(
      <TopBar title="T" switcher={{ items: leagues(12), currentId: 'l0', onSelect: vi.fn() }} />,
    );
    fireEvent.change(screen.getByRole('searchbox', HIDDEN), { target: { value: 'zzz' } });
    expect(screen.getByText('No leagues found')).toBeInTheDocument();
  });

  it('moves focus between leagues with the arrow keys', () => {
    render(
      <TopBar title="T" switcher={{ items: leagues(3), currentId: 'l0', onSelect: vi.fn() }} />,
    );
    // jsdom cannot open a popover, and focus() ignores display:none; drop the attribute to "open" it.
    document.querySelector('[popover]')?.removeAttribute('popover');
    const first = screen.getByRole('button', { name: 'League 0', current: true, ...HIDDEN });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: 'League 1', ...HIDDEN })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'League 1', ...HIDDEN }), {
      key: 'ArrowUp',
    });
    expect(first).toHaveFocus();
  });

  it('renders actions', () => {
    render(<TopBar title="T" actions={<button type="button">Add</button>} />);
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });
});
