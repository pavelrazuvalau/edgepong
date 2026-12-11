import type { PlayerView } from '@edgepong/contracts';
import { scoringPresets, type MatchRules } from '@edgepong/domain/scoring';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../../../shared/i18n';
import { MatchSettings } from './match-settings';

const presetRules = (preset: 'ittf-11' | 'legacy-21', gamesToWin: 1 | 2 | 3 | 4): MatchRules => {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`no preset ${preset}`);
  return found.value.rules(gamesToWin);
};
const player = (id: string, displayName: string): PlayerView => ({
  id,
  displayName,
  color: '#aa3344',
  initials: displayName.slice(0, 1),
  isMe: id === 'a',
});
const PLAYERS = { A: player('a', 'Anna'), B: player('b', 'Igor') };

function setup(defaults: MatchRules = presetRules('ittf-11', 2)) {
  const on = { onScoreLive: vi.fn(), onEnterResult: vi.fn(), onChangePlayer: vi.fn() };
  render(<MatchSettings players={PLAYERS} defaults={defaults} {...on} />);
  return on;
}
const format = () => screen.getByRole('radiogroup', { name: 'Format' });
const scoreLive = () => fireEvent.click(screen.getByRole('button', { name: 'Score live' }));
const enterResult = () => fireEvent.click(screen.getByRole('button', { name: 'Enter result' }));

describe('MatchSettings', () => {
  it('offers exactly "1 game", "Bo3", "Bo5", "Bo7", the default checked', () => {
    setup(presetRules('ittf-11', 3));
    const options = within(format()).getAllByRole('radio');
    expect(options.map((o) => o.textContent)).toEqual(['1 game', 'Bo3', 'Bo5', 'Bo7']);
    expect(within(format()).getByRole('radio', { name: 'Bo5' })).toBeChecked();
  });

  it('"1 game" sends gamesToWin 1 with the ittf-11 preset rules', () => {
    const on = setup();
    fireEvent.click(within(format()).getByRole('radio', { name: '1 game' }));
    scoreLive();
    expect(on.onScoreLive).toHaveBeenCalledWith({
      rules: presetRules('ittf-11', 1),
      rated: true,
    });
  });

  it.each([
    ['Bo3', 2],
    ['Bo5', 3],
    ['Bo7', 4],
  ] as const)('"%s" sends gamesToWin %i', (label, gamesToWin) => {
    const on = setup(presetRules('ittf-11', 1));
    fireEvent.click(within(format()).getByRole('radio', { name: label }));
    enterResult();
    expect(on.onEnterResult).toHaveBeenCalledWith({
      rules: presetRules('ittf-11', gamesToWin),
      rated: true,
    });
  });

  it('the 21-point choice behind "Game to" uses the legacy-21 preset', () => {
    const on = setup();
    const gameTo = screen.getByRole('button', { name: /Game to/ });
    expect(gameTo).toHaveAttribute('aria-expanded', 'false');
    expect(gameTo).toHaveTextContent('11 points');
    fireEvent.click(gameTo);
    expect(gameTo).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('radio', { name: '21 points' }));
    expect(gameTo).toHaveTextContent('21 points');
    scoreLive();
    expect(on.onScoreLive).toHaveBeenCalledWith({
      rules: presetRules('legacy-21', 2),
      rated: true,
    });
  });

  it('starts from a 21-point default and can go back to 11', () => {
    const on = setup(presetRules('legacy-21', 3));
    fireEvent.click(screen.getByRole('button', { name: /Game to/ }));
    fireEvent.click(screen.getByRole('radio', { name: '11 points' }));
    enterResult();
    expect(on.onEnterResult).toHaveBeenCalledWith({
      rules: presetRules('ittf-11', 3),
      rated: true,
    });
  });

  it('counts for rating by default; switched off it is a friendly', () => {
    const on = setup();
    const rated = screen.getByRole('switch', { name: 'Counts for rating' });
    expect(rated).toBeChecked();
    fireEvent.click(rated);
    scoreLive();
    expect(on.onScoreLive).toHaveBeenCalledWith({
      rules: presetRules('ittf-11', 2),
      rated: false,
    });
  });

  it('a tap on a player asks to change that player', () => {
    const on = setup();
    fireEvent.click(screen.getByRole('button', { name: /Igor/ }));
    expect(on.onChangePlayer).toHaveBeenCalledWith('B');
    fireEvent.click(screen.getByRole('button', { name: /Anna/ }));
    expect(on.onChangePlayer).toHaveBeenLastCalledWith('A');
  });
});
