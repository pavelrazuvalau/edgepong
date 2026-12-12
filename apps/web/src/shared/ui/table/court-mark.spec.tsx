import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../../i18n';
import { CourtMark } from './court-mark';

describe('CourtMark', () => {
  it.each([
    ['yellow', 'Yellow card', ['yellow']],
    ['yellow-red', 'Yellow-red card', ['yellow', 'red']],
    ['red', 'Red card', ['red']],
  ] as const)(
    'draws %s as card shapes, named for assistive technology and in a tooltip',
    (kind, name, cards) => {
      render(<CourtMark kind={kind} />);
      const mark = screen.getByRole('img', { name });
      expect(mark).toHaveAttribute('title', name);
      expect(
        [...mark.querySelectorAll('[data-card]')].map((c) => c.getAttribute('data-card')),
      ).toEqual(cards);
      expect(mark).not.toHaveTextContent(name); // the shape, not the words
    },
  );

  it('draws a time-out as "T" in a box, named Timeout', () => {
    render(<CourtMark kind="timeout" />);
    const mark = screen.getByRole('img', { name: 'Timeout' });
    expect(mark).toHaveTextContent('T');
    expect(mark.querySelector('[data-card]')).toBeNull();
  });
});
