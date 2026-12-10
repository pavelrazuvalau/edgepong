import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { AppFrame } from './app-frame';
import { TabBar } from './tab-bar';
import { SideRail } from './side-rail';
import type { Tab } from './tab';

const tabs: readonly Tab[] = ['Home', 'Matches', 'Players', 'More'].map((label) => ({
  id: label.toLowerCase(),
  label,
  icon: <i />,
}));
const four = tabs as readonly [Tab, Tab, Tab, Tab];

function navs(): [HTMLElement, HTMLElement] {
  const [rail, bar] = screen.getAllByRole('navigation', { hidden: true });
  if (!rail || !bar) throw new Error('expected the side rail and the tab bar');
  return [rail, bar];
}

describe('TabBar', () => {
  it('has exactly four tabs and marks the current one', () => {
    render(<TabBar items={four} current="matches" onSelect={vi.fn()} />);
    const nav = screen.getByRole('navigation');
    expect(within(nav).getAllByRole('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Matches', current: 'page' })).toBeInTheDocument();
  });

  it('reports the selection', () => {
    const onSelect = vi.fn();
    render(<TabBar items={four} current="home" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: 'Players' }));
    expect(onSelect).toHaveBeenCalledWith('players');
  });
});

describe('SideRail', () => {
  it('lists every tab and reports the selection', () => {
    const onSelect = vi.fn();
    render(
      <SideRail
        items={[...tabs, { id: 'x', label: 'Extra', icon: <i /> }]}
        current="home"
        onSelect={onSelect}
      />,
    );
    expect(screen.getAllByRole('button')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Extra' }));
    expect(onSelect).toHaveBeenCalledWith('x');
  });
});

describe('AppFrame', () => {
  it('renders the top bar, the content, the tab bar and the side rail', () => {
    render(
      <AppFrame tabs={tabs} current="home" onSelect={vi.fn()} topBar={<header>Bar</header>}>
        <p>Body</p>
      </AppFrame>,
    );
    expect(screen.getByText('Bar')).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { hidden: true })).toHaveLength(2);
  });

  it('switches between tab bar and rail by container width (820 px), not by script', () => {
    render(
      <AppFrame tabs={tabs} current="home" onSelect={vi.fn()} topBar={null}>
        <p>Body</p>
      </AppFrame>,
    );
    const [rail, bar] = navs();
    expect(rail).toHaveClass('hidden', '@min-[820px]:flex');
    expect(bar).toHaveClass('@min-[820px]:hidden');
    expect(bar.closest('.\\@container')).not.toBeNull();
  });

  it('gives the tab bar exactly four tabs even when more are passed', () => {
    const more = [...tabs, { id: 'x', label: 'Extra', icon: <i /> }];
    render(
      <AppFrame tabs={more} current="home" onSelect={vi.fn()} topBar={null}>
        <p>Body</p>
      </AppFrame>,
    );
    const [rail, bar] = navs();
    expect(within(bar).getAllByRole('button', { hidden: true })).toHaveLength(4);
    expect(within(rail).getAllByRole('button', { hidden: true })).toHaveLength(5);
  });
});
