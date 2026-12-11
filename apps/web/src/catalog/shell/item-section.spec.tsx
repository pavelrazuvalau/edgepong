import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GROUPS } from '../model/groups';
import type { ResolvedItem } from '../model/types';
import { ItemSection } from './item-section';

const group = GROUPS[0] ?? { slug: 'foundations', title: 'Foundations' };

function item() {
  const inline = vi.fn(() => <p>Inline content</p>);
  const screenRender = vi.fn(() => <p>Screen content</p>);
  const resolved: ResolvedItem = {
    slug: 'court',
    title: 'Court',
    description: 'The scorer court.',
    group,
    stories: [
      { id: 'court/start', title: 'Court 0:0', surface: 'table', render: inline },
      {
        id: 'court/full',
        title: 'Court on a whole screen',
        surface: 'page',
        layout: 'screen',
        render: screenRender,
      },
    ],
  };
  return { resolved, inline, screenRender };
}

describe('ItemSection', () => {
  it('is a region named by its heading, with the item slug as its id', () => {
    const { resolved } = item();
    render(<ItemSection item={resolved} />);
    const region = screen.getByRole('region', { name: 'Court' });
    expect(region).toHaveAttribute('id', 'court');
    expect(screen.getByRole('heading', { level: 2, name: 'Court' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(region).toHaveTextContent('The scorer court.');
  });

  it('renders inline stories with their caption and an Open menu', () => {
    const { resolved, inline } = item();
    render(<ItemSection item={resolved} />);
    expect(inline).toHaveBeenCalled();
    expect(screen.getByText('Inline content')).toBeInTheDocument();
    expect(screen.getByText('Court 0:0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Court 0:0' })).toBeInTheDocument();
  });

  it('shows screen stories as cards without rendering them', () => {
    const { resolved, screenRender } = item();
    render(<ItemSection item={resolved} />);
    expect(screenRender).not.toHaveBeenCalled();
    expect(screen.queryByText('Screen content')).toBeNull();
    expect(screen.getByText('Court on a whole screen')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open Court on a whole screen' }),
    ).toBeInTheDocument();
  });

  it('puts no main landmark on the page', () => {
    const { resolved } = item();
    render(<ItemSection item={resolved} />);
    expect(screen.queryByRole('main')).toBeNull();
  });

  it('keeps the heading for screen readers only when it would repeat the group title', () => {
    const { resolved } = item();
    render(<ItemSection item={resolved} headingHidden />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Court' });
    expect(heading).toHaveClass('sr-only');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('region', { name: 'Court' })).toHaveAttribute('id', 'court');
  });
});
