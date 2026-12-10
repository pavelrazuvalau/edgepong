import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../../i18n';
import { GameChip } from './game-chip';
import { GameChips } from './game-chips';

describe('GameChip', () => {
  it('shows the result and marks a won game by text, not colour alone', () => {
    render(
      <ul>
        <GameChip a={11} b={8} won visible />
      </ul>,
    );
    const chip = screen.getByRole('listitem');
    expect(chip).toHaveTextContent('11:8');
    expect(chip).toHaveTextContent('won by the winner');
    expect(chip.querySelector('[data-won]')?.className).toContain('border-ball');
  });

  it('is hidden from assistive technology until visible', () => {
    render(
      <ul>
        <GameChip a={11} b={8} won={false} visible={false} />
      </ul>,
    );
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });
});

describe('GameChips', () => {
  const games = (n: number) => Array.from({ length: n }, (_, i) => ({ a: 11, b: i }));

  it('renders one chip', () => {
    render(<GameChips games={games(1)} winnerSide="A" />);
    expect(
      within(screen.getByRole('list', { name: 'Games' })).getAllByRole('listitem'),
    ).toHaveLength(1);
  });

  it('renders seven chips that wrap', () => {
    render(<GameChips games={games(7)} winnerSide="A" />);
    const list = screen.getByRole('list', { name: 'Games' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
    expect(list.className).toContain('flex-wrap');
  });

  it('marks the games the winner took, per side', () => {
    const g = [
      { a: 11, b: 9 },
      { a: 7, b: 11 },
      { a: 11, b: 13 },
    ];
    const { rerender } = render(<GameChips games={g} winnerSide="B" />);
    const chips = () => screen.getAllByRole('listitem');
    expect(chips().map((c) => c.textContent)).toEqual([
      '11:9winner lost the game',
      '7:11won by the winner',
      '11:13won by the winner',
    ]);
    rerender(<GameChips games={g} winnerSide="A" />);
    expect(chips().map((c) => c.querySelector('[data-won]') !== null)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('marks nothing when there is no winner yet', () => {
    render(<GameChips games={games(2)} winnerSide={null} />);
    for (const chip of screen.getAllByRole('listitem')) {
      expect(chip.querySelector('[data-won]')).toBeNull();
      expect(chip.textContent).toMatch(/^\d+:\d+$/);
    }
  });
});
