import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { forgetRideNetwork } from '../../lib/useRideNetwork';

// Plan CP-13: the advanced screens of the rides and the example answer only while the server shows them. Off, their
// addresses open the ride screen: no link of before ends in an error.
const site = vi.hoisted(() => ({ rideExtras: false, ensaio: false }));
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, surfaces: { ...original.DEFAULT_SETTINGS.surfaces, rides: true, ...site } }),
  };
});
vi.mock('../../services/rideInterest', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/rideInterest')>()),
  rideNetworkOpen: () => Promise.resolve(false),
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

beforeEach(() => {
  site.rideExtras = false;
  site.ensaio = false;
  localStorage.clear();
  sessionStorage.clear();
  forgetRideNetwork();
});

describe('the advanced screens of the rides (plan CP-13)', () => {
  it.each(['/corridas/grupos', '/corridas/empresa', '/corridas/frota', '/corridas/modalidades', '/corridas/ensaio'])(
    'off, %s opens the ride screen', async path => {
      open(path);
      await waitFor(() => expect(address()).toBe('/corridas'), { timeout: 5000 });
    });

  it('on, each one keeps its address, apart from the other', async () => {
    site.ensaio = true;
    const example = open('/corridas/ensaio');
    expect(await screen.findByRole('heading', { name: 'Ensaio de corrida' }, { timeout: 5000 })).toBeInTheDocument();
    expect(address()).toBe('/corridas/ensaio');
    example.unmount();
    open('/corridas/modalidades');
    await waitFor(() => expect(address()).toBe('/corridas'), { timeout: 5000 });
  });
});
