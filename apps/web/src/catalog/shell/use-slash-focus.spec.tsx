import { fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSlashFocus } from './use-slash-focus';

function Page() {
  const ref = useRef<HTMLInputElement>(null);
  useSlashFocus(ref);
  return (
    <>
      <input ref={ref} aria-label="Search the catalog" />
      <input aria-label="Name" />
      <textarea aria-label="Notes" />
      <button type="button">Plain button</button>
    </>
  );
}

const search = () => screen.getByRole('textbox', { name: 'Search the catalog' });

describe('useSlashFocus', () => {
  it('focuses the search on "/" from the page and keeps the slash out of it', () => {
    render(<Page />);
    screen.getByRole('button', { name: 'Plain button' }).focus();
    const notCancelled = fireEvent.keyDown(document.activeElement ?? document.body, { key: '/' });
    expect(search()).toHaveFocus();
    expect(notCancelled).toBe(false);
  });

  it('leaves "/" alone while focus is in a text input or a textarea', () => {
    render(<Page />);
    for (const name of ['Name', 'Notes']) {
      const field = screen.getByRole('textbox', { name });
      field.focus();
      const notCancelled = fireEvent.keyDown(field, { key: '/' });
      expect(field).toHaveFocus();
      expect(notCancelled).toBe(true);
    }
  });

  it('ignores "/" with a modifier', () => {
    render(<Page />);
    fireEvent.keyDown(document.body, { key: '/', ctrlKey: true });
    expect(search()).not.toHaveFocus();
  });

  it('opens a folded disclosure around the search before focusing it (the phone Menu)', () => {
    function Folded() {
      const ref = useRef<HTMLInputElement>(null);
      useSlashFocus(ref);
      return (
        <details data-testid="menu">
          <summary>Menu</summary>
          <input ref={ref} aria-label="Search the catalog" />
        </details>
      );
    }
    render(<Folded />);
    // jsdom does not hide the content of a closed <details>; a browser does, and focus() then does nothing
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    let openWhenFocused: boolean | undefined;
    focus.mockImplementation(function (this: HTMLElement) {
      openWhenFocused = screen.getByTestId<HTMLDetailsElement>('menu').open;
    });
    fireEvent.keyDown(document.body, { key: '/' });
    focus.mockRestore();
    expect(openWhenFocused).toBe(true);
  });
});
