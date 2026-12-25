import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { busca } from '../../copy/cliente/busca';
import { porta } from '../../copy/trabalho/porta';
import { forgetRideNetwork } from '../../lib/useRideNetwork';

// DD238: with surface_rides off and the network closed, the site says nothing about rides and their addresses lead home.
const site = vi.hoisted(() => ({ rides: false, open: false }));
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, surfaces: { ...original.DEFAULT_SETTINGS.surfaces, rides: site.rides } }),
  };
});
vi.mock('../../services/rideInterest', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/rideInterest')>()),
  rideNetworkOpen: () => Promise.resolve(site.open),
}));

const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AppShell } = await import('../../AppShell');

const Address = () => <output aria-label="Endereço">{useLocation().pathname}</output>;
const open = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppShell />
        <Address />
      </MemoryRouter>
    </AuthProvider>,
  );
const address = () => screen.getByLabelText('Endereço').textContent;
/** Not every "corrida" is one of these: a running coach stays. */
const toRides = () =>
  [...document.querySelectorAll('a')].filter(link => /^\/(corridas|motorista)\b|servico[s=/]*(taxista|mototaxista|motorista-de-aplicativo)/.test(link.getAttribute('href') ?? ''));

beforeEach(() => {
  site.rides = false;
  site.open = false;
  localStorage.clear();
  sessionStorage.clear();
  forgetRideNetwork();
});

describe('the site without rides (DD238)', () => {
  it.each(['/corridas', '/corridas/motorista', '/corridas/convite', '/corridas/empresa', '/motorista', '/motorista/cadastro'])(
    'takes %s to the Home', async path => {
      open(path);
      await waitFor(() => expect(address()).toBe('/'), { timeout: 5000 });
      expect(toRides()).toHaveLength(0);
    });

  it('takes the trip of a booking back to the booking', async () => {
    open('/atendimentos/b1/mobilidade');
    await waitFor(() => expect(address()).not.toMatch(/mobilidade/), { timeout: 5000 });
  });

  it.each(['/servicos/taxista', '/servicos/motorista-de-aplicativo'])('takes %s to the list of services', async path => {
    open(path);
    await waitFor(() => expect(address()).toBe('/categorias'), { timeout: 5000 });
  });

  it('leaves "Dirigir" out of the door of who works', async () => {
    open('/para-profissionais');
    expect(await screen.findByRole('link', { name: new RegExp(`^${porta.servicos}`) }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(porta.dirigir)).not.toBeInTheDocument();
    expect(toRides()).toHaveLength(0);
  });

  it.each(['uber', 'táxi', 'preciso de uma corrida'])('answers "%s" without a ride, and with one way to every service', async words => {
    open(`/search?q=${encodeURIComponent(words)}`);
    await waitFor(() => expect(screen.getAllByRole('link', { name: busca.all })).toHaveLength(1), { timeout: 5000 });
    expect(screen.queryByText(busca.ride.closed.label)).not.toBeInTheDocument();
    expect(toRides()).toHaveLength(0);
  });

  it('says nothing of the rides on the Home, whatever is typed', async () => {
    open('/');
    await userEvent.type(await screen.findByRole('combobox', undefined, { timeout: 5000 }), 'uber');
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(toRides()).toHaveLength(0);
  });

  it('has them back with the switch, saying that they are closed', async () => {
    site.rides = true;
    open('/para-profissionais');
    expect(await screen.findByText(porta.dirigirFechado, undefined, { timeout: 5000 })).toBeInTheDocument();
  });

  it('shows them once the network opens, even with the switch off', async () => {
    site.open = true;
    open('/para-profissionais');
    expect(await screen.findByText(porta.dirigirDetalhe, undefined, { timeout: 5000 })).toBeInTheDocument();
  });
});
