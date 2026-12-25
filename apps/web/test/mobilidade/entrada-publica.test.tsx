import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tela } from '../../copy/corrida/tela';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import Corridas from '../../pages/mobilidade/Corridas';
import { onOldScreens } from '../fixtures/telasAntigas';

const { readDashboard, rpc, session } = vi.hoisted(() => ({
  readDashboard: vi.fn(), rpc: vi.fn(), session: { isAuthenticated: false },
}));
vi.mock('../../services/rides', async importOriginal => {
  const original = await importOriginal<typeof import('../../services/rides')>();
  return { ...original, getRideDashboard: readDashboard };
});
vi.mock('../../lib/supabase', () => ({ supabase: { rpc }, backendEnabled: true }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    mode: 'backend', loading: false, isAuthenticated: session.isAuthenticated,
    authUser: session.isAuthenticated ? { id: 'passageiro' } : null,
  }),
}));
// The example is a picture of the site itself: a visitor never loads the interactive map here.
const openMap = vi.hoisted(() => vi.fn());
vi.mock('../../components/mobility/RideCityMap', () => ({ default: openMap }));

function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/corridas" element={<Corridas />} />
      <Route path="/atendimentos/:id/mobilidade" element={<Corridas />} />
      <Route path="/entrar" element={<h1>Entrar</h1>} />
    </Routes>
  </MemoryRouter>);
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  forgetRideNetwork();
  session.isAuthenticated = false;
});

describe('entrada de mobilidade, na página de antes (?ui=antiga)', () => {
  onOldScreens();

  it('deixa o visitante escolher um trajeto, cotar e alterar o exemplo sem mandar nada dele ao servidor', async () => {
    open('/corridas');
    expect(await screen.findByRole('heading', { name: 'Sua corrida' })).toBeVisible();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(screen.queryByText('Trajeto de exemplo')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sou motorista' }))
      .toHaveAttribute('href', '/entrar?next=%2Fcorridas%2Fmotorista');
    fireEvent.click(screen.getByRole('link', { name: 'Ver exemplo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Para onde?' }));
    const form = () => within(screen.getByRole('form', { name: 'Trajeto de exemplo' }));
    const origin = form().getByRole('combobox', { name: 'Embarque' });
    const destination = form().getByRole('combobox', { name: 'Destino' });
    expect(origin).toHaveValue('italianinho');
    expect(destination).toHaveValue('oggi');
    expect(within(destination).getByRole('option', { name: 'Italianinho VB' })).toBeDisabled();
    expect(within(origin).getByRole('option', { name: 'Oggi Sorvetes' })).toBeDisabled();
    const map = screen.getByRole('figure', { name: 'Mapa do exemplo: Italianinho VB até Oggi Sorvetes' });
    expect(map.querySelector('polyline')).not.toBeNull();
    expect(within(map).getByRole('link', { name: /OpenStreetMap/ })).toBeVisible();
    fireEvent.click(form().getByRole('button', { name: 'Ver cotação fictícia' }));
    expect(screen.getByText('Cotação fictícia')).toBeVisible();
    expect(screen.getByText(/Cliente pagaria/)).toHaveTextContent(/30,00/);
    fireEvent.click(screen.getByText('Composição do preço'));
    expect(screen.getByText('Comissão do exemplo (10%)').nextElementSibling).toHaveTextContent('3,00');
    expect(screen.getByText('Motorista').nextElementSibling).toHaveTextContent('27,00');
    fireEvent.click(screen.getByRole('button', { name: 'Alterar trajeto' }));
    expect(screen.queryByText('Cotação fictícia')).not.toBeInTheDocument();
    fireEvent.change(form().getByRole('combobox', { name: 'Embarque' }), { target: { value: 'alcatrazes' } });
    fireEvent.change(form().getByRole('combobox', { name: 'Destino' }), { target: { value: 'sao-joao' } });
    fireEvent.click(form().getByRole('button', { name: 'Ver cotação fictícia' }));
    const changedMap = screen.getByRole('figure', { name: 'Mapa do exemplo: Rua dos Alcatrazes, 114 até São João Águas' });
    expect(changedMap.querySelector('polyline')).toBeNull();
    expect(openMap).not.toHaveBeenCalled();
    expect(readDashboard).not.toHaveBeenCalled();
    expect(rpc.mock.calls.every(call => call[0] === 'ride_network_open' && call.length === 1)).toBe(true);
  });
});

describe('entrada de mobilidade', () => {
  it('diz que ainda não há corridas e só oferece voltar ao início quando a rede está fechada', async () => {
    session.isAuthenticated = true;
    readDashboard.mockResolvedValue({ enabled: false, quote_enabled: false, quotes: [], rides: [] });
    rpc.mockResolvedValue({ data: null, error: null });
    open('/corridas');
    expect(await screen.findByRole('heading', { name: tela.semRedeTitulo })).toBeVisible();
    expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/']);
    expect(readDashboard).toHaveBeenCalledTimes(1);
    // Only whether the network is open, and whether this person once asked to be told of it
    await waitFor(() => expect(rpc.mock.calls).toEqual([['ride_network_open'], ['ride_notify_me_status']]));
  });

  it('mantém a autenticação para o transporte de um atendimento', async () => {
    open('/atendimentos/123/mobilidade');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible();
    expect(readDashboard).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
