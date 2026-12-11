import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OpenMenu } from './open-menu';

describe('OpenMenu', () => {
  it('is an "Open" button wired to a native popover', () => {
    render(<OpenMenu storyId="table/court-start" name="Court 0:0" />);
    const button = screen.getByRole('button', { name: 'Open Court 0:0' });
    expect(button).toHaveTextContent('Open');
    const menu = screen.getByLabelText('Open Court 0:0', { selector: '[popover]' });
    expect(menu).toHaveAttribute('popover', 'auto');
    expect(button.getAttribute('popovertarget')).toBe(menu.id);
  });

  it('links the story alone and in every viewport preset frame', () => {
    render(<OpenMenu storyId="table/court-start" name="Court 0:0" />);
    const links = screen
      .getAllByRole('link', { hidden: true })
      .map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Alone', '?story=table%2Fcourt-start'],
      ['phone-s 320 × 640', '?story=table%2Fcourt-start&frame=phone-s'],
      ['phone 390 × 844', '?story=table%2Fcourt-start&frame=phone'],
      ['phone-land 844 × 390', '?story=table%2Fcourt-start&frame=phone-land'],
      ['tablet 820 × 1180', '?story=table%2Fcourt-start&frame=tablet'],
      ['tablet-land 1180 × 820', '?story=table%2Fcourt-start&frame=tablet-land'],
      ['desktop 1280 × 800', '?story=table%2Fcourt-start&frame=desktop'],
      ['tv 1920 × 1080', '?story=table%2Fcourt-start&frame=tv'],
    ]);
  });
});
