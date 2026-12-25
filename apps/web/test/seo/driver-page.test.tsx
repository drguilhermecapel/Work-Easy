import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../contexts/AuthContext';
import AppShell from '../../AppShell';
import { RIDES_CLOSED, SERVICE_LEAD } from '../../catalog/prose.mjs';

vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: false }));
const network = vi.hoisted(() => ({ open: false }));
vi.mock('../../lib/useRideNetwork', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/useRideNetwork')>()),
  useRideNetwork: () => ({ open: network.open, loading: false, failed: false, retry: () => undefined }),
}));

const openPage = async (path: string, title: string) => {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppShell />
      </MemoryRouter>
    </AuthProvider>,
  );
  await screen.findByRole('heading', { level: 1, name: title });
};
const main = () => document.querySelector('main')!;

describe('the page about who drives for the rides', () => {
  beforeEach(() => vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '5511999999999'));
  afterEach(() => vi.unstubAllEnvs());

  it.each(['motorista-de-aplicativo', 'taxista', 'mototaxista'])('/servicos/%s says that no ride is taken yet and has nothing to tap for it', async slug => {
    network.open = false;
    await openPage(`/servicos/${slug}`, { 'motorista-de-aplicativo': 'Motorista de aplicativo', taxista: 'Taxista', mototaxista: 'Mototaxista' }[slug]!);
    expect(screen.getByText(RIDES_CLOSED)).toBeInTheDocument();
    expect(screen.queryByText(SERVICE_LEAD)).not.toBeInTheDocument();
    expect(main().querySelector('a[href^="/pedido"], a[href^="/register-provider"], a[href="/corridas"], a[href="/motorista"]')).toBeNull();
  });

  it('takes who needs a ride to the rides, and who drives to the registration of drivers, once they open', async () => {
    network.open = true;
    await openPage('/servicos/motorista-de-aplicativo', 'Motorista de aplicativo');
    expect(screen.queryByText(RIDES_CLOSED)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir uma corrida' })).toHaveAttribute('href', '/corridas');
    expect(screen.getByRole('link', { name: 'Quero dirigir' })).toHaveAttribute('href', '/motorista');
    expect(main().querySelector('a[href^="/pedido?servico=motorista-de-aplicativo"]')).toBeNull();
  });

  it('is not in the list of services, while the others open their request', async () => {
    network.open = false;
    await openPage('/categorias/transporte-de-passageiros', 'Transporte de passageiros');
    const hrefs = [...main().querySelectorAll('a')].map(link => link.getAttribute('href'));
    expect(hrefs.filter(href => /motorista-de-aplicativo|taxista/.test(href ?? ''))).toEqual([]);
    expect(hrefs).not.toContain('/pedido?servico=motorista-de-aplicativo');
    expect(hrefs.some(href => href?.startsWith('/pedido?servico='))).toBe(true);
  });
});
