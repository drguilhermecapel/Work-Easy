import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { CLIENT_ID, PROVIDER_ID, bookingRow, newWorld, noAdmin, worldTables, type FakeSupabase, type World } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const fake = supabase as unknown as FakeSupabase;

// The list is in listas-antigas and meus-servicos. Here, what is common to both sides and what is left for who is on neither. The page of the client is in concluir-avaliar,
// pagamento-pix and escolher-horario; the one of who works, in test/pro/atendimento-trabalho.

let world: World;

const signInAs = (id: string) => {
  world.userId = id;
  fake.session = { access_token: 't', user: { id, email: 'a@example.com' } };
};

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
          <Route path="/entrar" element={<p>Tela de entrar</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

describe('/atendimentos/:id with a backend', () => {
  // The device is far from Brasília: times must still read as São Paulo time
  const originalTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Asia/Tokyo';
  });
  afterAll(() => {
    process.env.TZ = originalTz;
  });

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    fake.reset();
    world = newWorld();
    world.bookings = [bookingRow({ notes: 'Levar produtos' })];
    fake.tables = worldTables(world);
    fake.rpcs = { ...noAdmin, booking_address: () => ({ data: null, error: null }) };
    signInAs(CLIENT_ID);
  });

  it('sends visitors to /entrar', async () => {
    fake.session = null;
    renderAt('/atendimentos/book-1');
    expect(await screen.findByText('Tela de entrar')).toBeInTheDocument();
  });

  it('tells the client the hour of São Paulo and the note, wherever the device is', async () => {
    renderAt('/atendimentos/book-1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Diarista' })).toBeInTheDocument();
    expect(screen.getByText(/15\/01\/2030, 13:00 às 14:00/)).toBeInTheDocument();
    expect(screen.getByText('Levar produtos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ana Diarista/ })).toHaveAttribute('href', '/p/ana-diarista');
  });

  it('keeps the page usable when the notice of a change of hour cannot be read', async () => {
    fake.tables.service_project_notices = () => ({ data: null, error: { code: '42501', message: 'permission denied' } });
    renderAt('/atendimentos/book-1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Diarista' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.revisarTitulo })).not.toBeInTheDocument();
  });

  it.each([
    ['/atendimentos/nao-existe', undefined, 'Não encontramos o que você procurou.'],
    ['/atendimentos/book-1', { code: '42501', message: 'permission denied for table bookings' }, 'Você não tem permissão para acessar ou alterar estes dados.'],
  ])('says in plain words why %s did not open, with the way to the list', async (path, failure, message) => {
    if (failure) world.errors.bookings = failure;
    renderAt(path);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('link', { name: 'Voltar para a lista' })).toHaveAttribute('href', '/atendimentos');
  });

  it('shows what happened, with nothing to tap, to who is on neither side of it (an administrator)', async () => {
    signInAs('admin-1');
    world.events = [
      { id: 'e1', booking_id: 'book-1', from_status: null, to_status: 'requested', actor_id: CLIENT_ID, reason: null, at: '2030-01-10T12:00:00Z' },
      { id: 'e2', booking_id: 'book-1', from_status: 'requested', to_status: 'accepted', actor_id: PROVIDER_ID, reason: 'Combinado', at: '2030-01-10T15:30:00Z' },
    ];
    renderAt('/atendimentos/book-1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Diarista' })).toBeInTheDocument();
    expect(screen.getByText(/15\/01\/2030, 13:00 às 14:00/)).toBeInTheDocument();
    const history = within(screen.getByRole('heading', { name: 'Histórico' }).closest('section') as HTMLElement);
    expect(history.getByText('Aguardando o profissional → Aceito')).toBeInTheDocument();
    expect(history.getByText('Cliente · 10/01/2030 09:00')).toBeInTheDocument();
    expect(history.getByText('Profissional · 10/01/2030 12:30')).toBeInTheDocument(); // 15:30 UTC
    expect(history.getByText('Motivo: Combinado')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
