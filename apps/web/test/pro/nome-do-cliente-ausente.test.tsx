import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ganhos } from '../../copy/trabalho/ganhos';
import { simples } from '../../copy/trabalho/simples';
import { CLIENT_ID, PROVIDER_ID, bookingRow, newWorld, paymentRow, worldTables } from '../cliente/fake';
import { baseTables, ok, providerRow, type ProFake } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// After a block, the database no longer gives the name of the other side of a job that is over (private.shares_contact).
// The screens of who works say "Cliente" there: never an empty name, and never an error.

const OVER = bookingRow({ status: 'completed', provider_client_id: null, period: '["2026-11-10 17:00:00+00","2026-11-10 19:00:00+00")' });
const LINE = new RegExp(`^${simples.trabalho.cliente} · Diarista`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  sessionStorage.clear();
  localStorage.clear();
  fake.reset();
  fake.session = { access_token: 't', user: { id: PROVIDER_ID, email: 'ana@example.com' } };
  const provider = providerRow({ id: PROVIDER_ID });
  const tables = worldTables({ ...newWorld(PROVIDER_ID), bookings: [OVER], profiles: [] });
  fake.tables = {
    ...tables,
    ...baseTables({ provider }),
    profiles: tables.profiles,
    providers: () => ok(provider),
    consents: tables.consents,
    bookings: tables.bookings,
    payments: () => ok([paymentRow({ quote_id: null, platform_fee_cents: 0, received_at: '2026-11-11T12:00:00Z', created_at: '2026-11-10T20:00:00Z' })]),
    provider_clients: () => ok([]),
    provider_payment_accounts: () => ok({ status: 'active', created_at: '2026-10-01T12:00:00Z' }),
    availability: () => ok([]),
    time_off: () => ok([]),
    quotes: () => ok([]),
    subscriptions: () => ok(null),
  };
  fake.rpcs.team_shift_agenda = () => ok([]);
  fake.rpcs.ride_network_open = () => ok(false);
});
afterEach(() => vi.useRealTimers());

/** The name was asked for, and the database gave no row. */
const asked = () => fake.tableCalls.some(call => call.table === 'profiles' && JSON.stringify(call.filters).includes(CLIENT_ID));

describe('a job that is over, of a client whose name the database no longer gives', () => {
  it('is on the page of the job as a client', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/atendimentos/book-1']}>
          <Routes><Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} /></Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText(LINE)).toBeInTheDocument();
    expect(asked()).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('and in the earlier jobs of the agenda', async () => {
    renderPro('/pro/agenda');
    await userEvent.click(await screen.findByText(simples.maisOpcoes));
    expect(within(screen.getByRole('region', { name: 'Anteriores' })).getByText(LINE)).toBeInTheDocument();
    expect(asked()).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('and in the earnings', async () => {
    renderPro('/pro/ganhos');
    expect(await screen.findByRole('heading', { level: 3, name: `Diarista · ${ganhos.cliente}` })).toBeInTheDocument();
    expect(asked()).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
