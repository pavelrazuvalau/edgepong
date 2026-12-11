import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useScrollToHash } from './use-scroll-to-hash';

function Page({ ready }: { ready: boolean }) {
  useScrollToHash(ready);
  return (
    <section id="summary" aria-labelledby="summary-heading">
      <h2 id="summary-heading" tabIndex={-1}>
        Summary
      </h2>
    </section>
  );
}

let resolveFonts: () => void = () => undefined;
const scrollIntoView = vi.fn();

beforeEach(() => {
  const fontsReady = new Promise<void>((resolve) => {
    resolveFonts = resolve;
  });
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: fontsReady } });
  Element.prototype.scrollIntoView = scrollIntoView;
  window.history.replaceState(null, '', '/catalog.html?group=screens#summary');
});

afterEach(() => {
  scrollIntoView.mockReset();
  window.history.replaceState(null, '', '/');
});

const heading = () => document.getElementById('summary-heading');

describe('useScrollToHash', () => {
  it('waits for the content to be ready', async () => {
    render(<Page ready={false} />);
    await act(async () => {
      resolveFonts();
      await Promise.resolve();
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(heading()).not.toHaveFocus();
  });

  it('waits for the fonts once the content is ready', async () => {
    render(<Page ready />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
    await act(async () => {
      resolveFonts();
      await Promise.resolve();
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('summary'));
    expect(heading()).toHaveFocus();
  });

  it('scrolls to and focuses a later hash change', async () => {
    render(
      <>
        <Page ready />
        <section id="other" aria-labelledby="other-heading">
          <h2 id="other-heading" tabIndex={-1}>
            Other
          </h2>
        </section>
      </>,
    );
    await act(async () => {
      resolveFonts();
      await Promise.resolve();
    });
    scrollIntoView.mockReset();
    act(() => {
      window.history.replaceState(null, '', '#other');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('other'));
    expect(document.getElementById('other-heading')).toHaveFocus();
  });

  it('does nothing without a hash or a matching element', async () => {
    window.history.replaceState(null, '', '/catalog.html?group=screens#missing');
    render(<Page ready />);
    await act(async () => {
      resolveFonts();
      await Promise.resolve();
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('without a hash, opens at the top with focus taken off the content', async () => {
    window.history.replaceState(null, '', '/catalog.html?group=table');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    render(
      <>
        <input aria-label="Search the catalog" />
        <main>
          <Page ready />
          <button type="button">Next game</button>
        </main>
      </>,
    );
    screen.getByRole('button', { name: 'Next game' }).focus();
    await act(async () => {
      resolveFonts();
      await Promise.resolve();
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(document.body).toHaveFocus();
    scrollTo.mockRestore();
  });

  it('without a hash, leaves focus outside the content alone', async () => {
    window.history.replaceState(null, '', '/catalog.html?group=table');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    render(
      <>
        <input aria-label="Search the catalog" />
        <main>
          <Page ready />
        </main>
      </>,
    );
    screen.getByRole('textbox', { name: 'Search the catalog' }).focus();
    await act(async () => {
      resolveFonts();
      await Promise.resolve();
    });
    expect(screen.getByRole('textbox', { name: 'Search the catalog' })).toHaveFocus();
    scrollTo.mockRestore();
  });
});
