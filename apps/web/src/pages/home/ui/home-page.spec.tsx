import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../../../shared/i18n';
import { HomePage } from './home-page';

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <HomePage />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

const pendingFetch = () => vi.fn(() => new Promise<Response>(() => undefined));

describe('HomePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the title and the app version', () => {
    vi.stubGlobal('fetch', pendingFetch());
    renderHome();
    expect(screen.getByRole('heading', { name: 'EdgePong' })).toBeInTheDocument();
    expect(screen.getByText('Version 0.0.0+dev')).toBeInTheDocument();
  });

  it('shows a checking state while the request is pending', () => {
    vi.stubGlobal('fetch', pendingFetch());
    renderHome();
    expect(screen.getByText('Checking server…')).toBeInTheDocument();
  });

  it('shows the server version when healthy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ status: 'ok', version: '1.2.3', commit: 'abc' })),
    );
    renderHome();
    expect(await screen.findByText('Server OK · 1.2.3')).toBeInTheDocument();
  });

  it('shows unreachable when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    renderHome();
    expect(await screen.findByText('Server unreachable')).toBeInTheDocument();
  });

  it('shows unreachable on a non-2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('x', { status: 503 })));
    renderHome();
    expect(await screen.findByText('Server unreachable')).toBeInTheDocument();
  });
});
