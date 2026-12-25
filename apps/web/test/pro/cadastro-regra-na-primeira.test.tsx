import { Suspense } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NEIGHBORHOODS, baseTables, ok, policyRow, profileRow, signInProvider, USER_ID, type ProFake, type Result } from './fake';
import { kit } from '../../copy/comum/kit';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { forgetRideNetwork } from '../../lib/useRideNetwork';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, pilotNeighborhoods: [], featuredOccupations: [], uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' as const } }),
  };
});
const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const fake = supabase as unknown as ProFake;
const NUTRITION = policyRow('nutricionista', { regulated: true, registry_name: 'CRN', verification: ['documento_selfie', 'registro_profissional'] });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
  forgetRideNetwork();
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    profiles: () => ok(profileRow(USER_ID, { role: 'client', full_name: null, phone: null })),
    neighborhoods: () => ok(NEIGHBORHOODS),
  };
  fake.rpcs.ride_network_open = () => ok(false);
  fake.rpcs.my_worker_waitlist = () => ok(null);
});

it('a rule that arrived while the person was still on the first question is asked right after it', async () => {
  let arrive!: () => void;
  fake.tables.occupation_policies = () => new Promise<Result>(resolve => { arrive = () => resolve(ok([NUTRITION])); }) as never;
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/pro/cadastro']}>
        <Suspense fallback={<p>Carregando…</p>}>
          <Routes>
            {proRoutes}
            <Route path="*" element={null} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </AuthProvider>,
  );
  const field = await screen.findByLabelText(t.oQue);
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    // Typed whole, it is chosen by itself; the person reads the screen for some seconds before "Continuar"
    await user.type(field, 'nutricionista');
    expect(await screen.findByText(t.entendi('Nutricionista'))).toBeInTheDocument();
    await waitFor(() => expect(arrive).toBeDefined());
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await act(async () => arrive());
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(t.oQue);
    await user.click(screen.getByRole('button', { name: kit.next }));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(t.registro);
  } finally {
    vi.useRealTimers();
  }
});
