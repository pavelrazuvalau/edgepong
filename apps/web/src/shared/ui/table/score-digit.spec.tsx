import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { animateSpy, reducedMotion, resetMotionSpy } from '../../../test-utils/motion-spy';

vi.mock(
  '../motion/use-reduced-motion',
  async () => (await import('../../../test-utils/motion-spy')).reducedMotionModule,
);
vi.mock('motion/react', async (importOriginal) =>
  (await import('../../../test-utils/motion-spy')).withAnimateSpy(
    await importOriginal<typeof import('motion/react')>(),
  ),
);

import '../../i18n';
import { ScoreDigit } from './score-digit';

afterEach(resetMotionSpy);

describe('ScoreDigit', () => {
  it('renders two digits in a fixed two-character slot with tabular figures', () => {
    render(<ScoreDigit value={23} size="phone" />);
    const slot = screen.getByText('23');
    expect(slot.className).toContain('min-w-[2ch]');
    expect(slot.className).toContain('tabular-nums');
  });

  it('keeps the same slot for one digit', () => {
    render(<ScoreDigit value={7} size="tv" />);
    expect(screen.getByText('7').className).toContain('min-w-[2ch]');
  });

  it('does not animate on the first render', () => {
    render(<ScoreDigit value={3} size="phone" />);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('pops from below when the value changes', () => {
    const { rerender } = render(<ScoreDigit value={3} size="phone" />);
    rerender(<ScoreDigit value={4} size="phone" />);
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(animateSpy).toHaveBeenCalledTimes(1);
    expect(animateSpy.mock.calls[0]?.[2]).toMatchObject({ duration: 0.25 });
  });

  it('two changes within the pop duration end on the latest value', () => {
    const { rerender } = render(<ScoreDigit value={3} size="phone" />);
    rerender(<ScoreDigit value={4} size="phone" />);
    rerender(<ScoreDigit value={5} size="phone" />);
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.queryByText('4')).not.toBeInTheDocument();
    expect(animateSpy).toHaveBeenCalledTimes(2);
  });

  it('maps sizes: 6rem phone, larger remote, vmin tv', () => {
    const { rerender } = render(<ScoreDigit value={1} size="phone" />);
    expect(screen.getByText('1').className).toContain('text-score');
    rerender(<ScoreDigit value={1} size="remote" />);
    expect(screen.getByText('1').className).toContain('text-[length:min(9rem,24vw)]');
    rerender(<ScoreDigit value={1} size="tv" />);
    expect(screen.getByText('1').className).toContain('vmin');
  });

  it('has a court size, as large as the court half it sits in allows', () => {
    render(<ScoreDigit value={4} size="court" />);
    expect(screen.getByText('4').className).toContain('min(88cqi,40cqb)');
  });

  it('has a numeral size for the summary (spec §4.2 numeral)', () => {
    render(<ScoreDigit value={2} size="numeral" />);
    expect(screen.getByText('2').className).toContain('text-numeral');
  });

  it('does not re-animate when re-rendered with the same value', () => {
    const { rerender } = render(<ScoreDigit value={3} size="phone" />);
    rerender(<ScoreDigit value={3} size="remote" />);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('starts no animation under reduced motion, and shows the final value', () => {
    reducedMotion.value = true;
    const { rerender } = render(<ScoreDigit value={3} size="phone" />);
    rerender(<ScoreDigit value={4} size="phone" />);
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(animateSpy).not.toHaveBeenCalled();
  });
});
