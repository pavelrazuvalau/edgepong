import { scoringPresets, type MatchRules } from '@edgepong/domain/scoring';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../../../shared/i18n';
import { EnterResultForm } from './enter-result-form';

const rulesOf = (preset: 'ittf-11' | 'legacy-21', gamesToWin: 1 | 2 | 3 | 4): MatchRules => {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`no preset ${preset}`);
  return found.value.rules(gamesToWin);
};
const BO3 = rulesOf('ittf-11', 2);
const NAMES = { A: 'Anna', B: 'Igor' };

function setup(rules: MatchRules = BO3) {
  const onContinue = vi.fn();
  render(<EnterResultForm rules={rules} names={NAMES} onContinue={onContinue} />);
  return onContinue;
}
const field = (side: 'A' | 'B', game: number) =>
  screen.getByRole<HTMLInputElement>('textbox', {
    name: `${side === 'A' ? 'Anna' : 'Igor'}, game ${game}`,
  });
const rows = () => screen.getAllByRole('group', { name: /^Game \d$/ });
/** Types `raw` one character at a time, as a keypad would. */
function type(input: HTMLInputElement, raw: string) {
  for (let i = 1; i <= raw.length; i += 1) {
    fireEvent.change(input, { target: { value: raw.slice(0, i) } });
  }
}
/** Enters `games` as "a b" pairs, each game into its own row. */
function enter(...games: string[]) {
  games.forEach((game, i) => {
    const [a = '', b = ''] = game.split(' ');
    type(field('A', i + 1), a);
    type(field('B', i + 1), b);
  });
}
const total = () => screen.getByTestId('result-total');
const continueButton = () => screen.getByRole('button', { name: 'Continue' });

describe('EnterResultForm', () => {
  it('starts with one row and Continue off', () => {
    setup();
    expect(rows()).toHaveLength(1);
    expect(total()).toHaveTextContent('0 : 0');
    expect(continueButton()).toBeDisabled();
  });

  it('"11 7 / 9 11 / 11 5" gives 2 : 1 and enables Continue with the played outcome', () => {
    const onContinue = setup();
    enter('11 7');
    expect(rows()).toHaveLength(2);
    expect(total()).toHaveTextContent('1 : 0');
    expect(continueButton()).toBeDisabled();
    enter('11 7', '9 11');
    expect(rows()).toHaveLength(3);
    expect(total()).toHaveTextContent('1 : 1');
    enter('11 7', '9 11', '11 5');
    expect(rows()).toHaveLength(3);
    expect(total()).toHaveTextContent('2 : 1');
    expect(continueButton()).toBeEnabled();
    fireEvent.click(continueButton());
    expect(onContinue).toHaveBeenCalledWith({
      kind: 'played',
      winner: 'A',
      games: [
        [11, 7],
        [9, 11],
        [11, 5],
      ],
    });
  });

  it('"11 10" shows the game rule in words, no new row and Continue off', () => {
    setup();
    enter('11 10');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Game 1 cannot end 11 : 10: a game ends at 11, or two points clear after 10 all',
    );
    expect(field('B', 1)).toHaveAttribute('aria-invalid', 'true');
    expect(field('B', 1)).toHaveAccessibleDescription(/Game 1 cannot end 11 : 10/);
    expect(rows()).toHaveLength(1);
    expect(continueButton()).toBeDisabled();
  });

  it('an unfinished game says the winner needs the game points', () => {
    setup();
    type(field('A', 1), '9');
    type(field('B', 1), '7');
    // a single digit may still grow ("1" → "11"): the error waits for the field to be left
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(field('B', 1));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Game 1 is not finished: the winner needs 11 points',
    );
  });

  it('a fixed score clears the message', () => {
    setup();
    enter('11 10');
    type(field('B', 1), '');
    type(field('B', 1), '9');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it('a game after the decider is refused in words', () => {
    setup();
    enter('11 7', '9 11', '11 5');
    // Game 2 changed so that Anna had already won: game 3 comes after the decider.
    type(field('A', 2), '');
    type(field('B', 2), '');
    type(field('A', 2), '11');
    type(field('B', 2), '9');
    fireEvent.blur(field('B', 2));
    expect(screen.getByRole('alert')).toHaveTextContent('The match was already won before game 3');
    expect(continueButton()).toBeDisabled();
  });

  it('one-game format shows one row only', () => {
    const onContinue = setup(rulesOf('ittf-11', 1));
    expect(rows()).toHaveLength(1);
    enter('7 11');
    expect(rows()).toHaveLength(1);
    expect(total()).toHaveTextContent('0 : 1');
    fireEvent.click(continueButton());
    expect(onContinue).toHaveBeenCalledWith({ kind: 'played', winner: 'B', games: [[7, 11]] });
  });

  it('accepts a deuce run "23 21"', () => {
    const onContinue = setup(rulesOf('ittf-11', 1));
    enter('23 21');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(continueButton());
    expect(onContinue).toHaveBeenCalledWith({ kind: 'played', winner: 'A', games: [[23, 21]] });
  });

  it('judges a 21-point game by the legacy rules', () => {
    setup(rulesOf('legacy-21', 1));
    enter('21 15');
    expect(continueButton()).toBeEnabled();
  });

  it('a completed field moves the cursor on, row by row, then to Continue', () => {
    setup();
    field('A', 1).focus();
    type(field('A', 1), '11');
    expect(field('B', 1)).toHaveFocus();
    type(field('B', 1), '13');
    // 11 : 13 is a game: the next row appears and takes the cursor
    expect(field('A', 2)).toHaveFocus();
    type(field('A', 2), '11');
    type(field('B', 2), '9');
    fireEvent.blur(field('B', 2));
    field('A', 3).focus();
    type(field('A', 3), '12');
    type(field('B', 3), '14');
    expect(continueButton()).toHaveFocus();
  });

  it('a single digit keeps the cursor (it may become two)', () => {
    setup();
    field('A', 1).focus();
    type(field('A', 1), '1');
    expect(field('A', 1)).toHaveFocus();
  });

  it('shows the format and the game points', () => {
    setup(rulesOf('legacy-21', 4));
    expect(screen.getByText('Bo7 · to 21')).toBeInTheDocument();
  });
});
