import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CLIENT_ID, bookingRow, newWorld, noAdmin, paymentRow, worldTables, type FakeSupabase } from './fake';
import { onOldScreens } from '../fixtures/telasAntigas';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const fake = supabase as unknown as FakeSupabase;

// Own file: loadPublicSettings caches the first answer for the whole session
onOldScreens();

describe('held payment wording needs platform_settings.escrow_enabled', () => {
  beforeEach(() => {
    fake.reset();
    const world = newWorld();
    world.bookings = [bookingRow()];
    world.settings = [{ key: 'escrow_enabled', value: true }];
    fake.tables = worldTables(world);
    fake.rpcs = { ...noAdmin };
    fake.session = { access_token: 't', user: { id: CLIENT_ID } };
  });

  it('mentions the held payment when escrow is on', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/atendimentos/book-1']}>
          <Routes>
            <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText(/O valor fica guardado com o WorkEasy/)).toBeInTheDocument();
    expect(screen.queryByText(/O pagamento é feito pelo app/)).not.toBeInTheDocument();
  });
});

describe('a payment kept until the client confirms (DD240)', () => {
  it.each([
    ['received', /recebido e guardado até o serviço ser confirmado/],
    ['released', /^(?!.*guardado).* pelo app:/],
  ])('says where the money is when it is %s, whatever the setting says now', async (status, text) => {
    const { default: PaymentPanel } = await import('../../components/cliente/PaymentPanel');
    const { roleIn } = await import('../../services/bookings');
    const raw = bookingRow();
    const booking = {
      ...(raw as never as Parameters<typeof PaymentPanel>[0]['booking']),
      when: null,
      role: roleIn(raw as never, CLIENT_ID),
      counterpart_name: null,
      counterpart_slug: null,
    };
    render(
      <MemoryRouter>
        <PaymentPanel booking={booking} payments={[paymentRow({ status, escrow: true }) as never]} escrowEnabled={false} today="2030-01-01" onChanged={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });
});
