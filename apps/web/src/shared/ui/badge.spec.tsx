import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import { Badge } from './badge';

describe('Badge', () => {
  it.each([
    ['you', 'You'],
    ['lot', 'Lot'],
    ['yellow', 'Yellow card'],
    ['yellow-red', 'Yellow-red card'],
    ['red', 'Red card'],
    ['timeout', 'Timeout'],
  ] as const)('%s has a text label', (kind, text) => {
    render(<Badge kind={kind} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
