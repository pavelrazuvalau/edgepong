import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from './dialog';

function Harness({ onClose = () => undefined }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <Dialog
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Discard match?"
        actions={
          <>
            <button type="button" onClick={() => setOpen(false)}>
              Keep
            </button>
            <button type="button">Discard</button>
          </>
        }
      >
        <p>The score will be lost.</p>
      </Dialog>
    </>
  );
}

const dialog = () => document.querySelector('dialog') as HTMLDialogElement;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Dialog', () => {
  it('opens modally, labelled by its title, with body and actions', () => {
    const show = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open dialog' }));
    expect(show).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Discard match?' })).toBe(dialog());
    expect(screen.getByText('The score will be lost.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument();
  });

  it('Escape (cancel) is prevented and asks the parent to close once', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open dialog' }));
    const cancel = new Event('cancel', { cancelable: true });
    act(() => {
      dialog().dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a backdrop tap closes, a tap on the text does not', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open dialog' }));
    fireEvent.click(screen.getByText('The score will be lost.'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(dialog());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('focuses the first control inside and returns focus to the opener when the parent closes it', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open dialog' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(dialog()).not.toHaveAttribute('open'));
    expect(opener).toHaveFocus();
  });

  it('closes the native dialog once and without calling onClose when the parent sets open=false', async () => {
    const onClose = vi.fn();
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(dialog()).not.toHaveAttribute('open'));
    expect(close).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a native close while the parent still says open asks the parent to close', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="T" actions={<button type="button">OK</button>}>
        x
      </Dialog>,
    );
    act(() => {
      dialog().close();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('[data-autofocus] wins over an earlier focusable control', () => {
    render(
      <Dialog
        open
        onClose={() => undefined}
        title="T"
        actions={
          <>
            <button type="button">First</button>
            <button type="button" data-autofocus>
              Preferred
            </button>
          </>
        }
      >
        x
      </Dialog>,
    );
    expect(screen.getByRole('button', { name: 'Preferred' })).toHaveFocus();
  });

  it('unmounting while open returns focus to the opener', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(
      <Dialog open onClose={() => undefined} title="T" actions={<button type="button">OK</button>}>
        x
      </Dialog>,
    );
    expect(screen.getByRole('button', { name: 'OK' })).toHaveFocus();
    unmount();
    await waitFor(() => expect(opener).toHaveFocus());
    opener.remove();
  });
});
