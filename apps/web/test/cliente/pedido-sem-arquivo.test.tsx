import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { combinado } from '../../copy/cliente/combinado';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { isEq, profileRow, type FakeSupabase } from '../web/fakeSupabase';

// The internet drops while the request is open: choosing the time, editing and the address load later, and a file that
// does not arrive must not take the whole request away (lib/lazyPiece.ts).

/** The pieces whose file does not arrive now. */
const { lost } = vi.hoisted(() => ({ lost: new Set<string>() }));
const piece = vi.hoisted(() => (name: string, make: () => unknown) => () => {
  if (lost.has(name)) throw new TypeError('Failed to fetch dynamically imported module');
  return { default: make() };
});

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../components/cliente/LiveAccept', piece('LiveAccept', () => ({ onAccepted }: { onAccepted: (id: string) => void }) => <button onClick={() => onAccepted('booking-1')}>Sábado, 9h</button>));
vi.mock('../../components/cliente/EditRequestForm', piece('EditRequestForm', () => () => <p>Formulário</p>));
vi.mock('../../components/cliente/BookingAddressSheet', piece('BookingAddressSheet', () => () => <p>Endereço</p>));

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: PedidoAoVivo } = await import('../../pages/cliente/PedidoAoVivo');
const fake = supabase as unknown as FakeSupabase;

const REQUEST = {
  id: 'req-1', client_id: 'user-1', occupation_slug: 'diarista', neighborhood_id: 'nb-1', description: 'Faxina de apartamento', preferred_dates: null, urgent: false,
  wanted_day: null, wanted_period: null, status: 'open', expires_at: '2100-01-08T12:00:00Z', created_at: '2100-01-01T12:00:00Z',
};
const PROPOSAL = {
  id: 'prop-1', request_id: 'req-1', provider_id: 'prov-1', price_cents: 18000, message: 'Posso ir no sábado.', valid_until: null, available_from: null, status: 'sent',
  created_at: '2100-01-01T12:05:00Z', updated_at: '2100-01-01T12:05:00Z',
};

const open = (answered: boolean) => {
  fake.tables.proposals = () => ({ data: answered ? [PROPOSAL] : [], error: null });
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/pedidos/req-1']}>
        <Routes>
          <Route path="/pedidos/:id" element={<PedidoAoVivo id="req-1" />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
};

beforeEach(() => {
  localStorage.clear();
  fake.reset();
  fake.session = { access_token: 't', user: { id: 'user-1', email: 'maria@example.com' } };
  fake.tables = {
    profiles: () => ({ data: profileRow('user-1'), error: null }),
    neighborhoods: () => ({ data: [{ id: 'nb-1', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' }], error: null }),
    requests: call => ({ data: isEq(call, 'id', 'req-1') ? REQUEST : [REQUEST], error: null }),
    bookings: () => ({ data: [], error: null }),
    providers: () => ({ data: [{ id: 'prov-1', display_name: 'Ana Souza', slug: 'ana-souza' }], error: null }),
  };
  fake.rpcs = { is_admin: () => ({ data: false, error: null }), request_live_status: () => ({ data: null, error: null }), request_responders: () => ({ data: [], error: null }) };
  lost.clear();
});

describe('a part of the request whose file does not arrive', () => {
  it('choosing the time: says so, goes back to the answers, and works once the internet is back', async () => {
    lost.add('LiveAccept');
    open(true);
    await userEvent.click(await screen.findByRole('button', { name: t.escolher }));
    expect(await screen.findByText(t.semParte)).toBeInTheDocument();
    expect(screen.getByText('Posso ir no sábado.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.voltar }));
    lost.clear();
    await userEvent.click(screen.getByRole('button', { name: t.escolher }));
    expect(await screen.findByRole('button', { name: 'Sábado, 9h' })).toBeInTheDocument();
  });

  it('editing: says so and goes back to the request', async () => {
    lost.add('EditRequestForm');
    open(false);
    await userEvent.click(await screen.findByText(t.mais));
    await userEvent.click(screen.getByRole('button', { name: t.editar }));
    expect(await screen.findByText(t.semParte)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.voltar }));
    expect(await screen.findByText(t.mais)).toBeInTheDocument();
    expect(screen.queryByText(t.semParte)).not.toBeInTheDocument();
  });

  it('the address: the choice stands, and the way to what was agreed stays', async () => {
    lost.add('BookingAddressSheet');
    open(true);
    await userEvent.click(await screen.findByRole('button', { name: t.escolher }));
    await userEvent.click(await screen.findByRole('button', { name: 'Sábado, 9h' }));
    expect(await screen.findByRole('heading', { name: combinado.aceitoTitulo })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: combinado.verAtendimento })).toHaveAttribute('href', '/atendimentos/booking-1');
  });
});
