import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Corridas from '../../pages/mobilidade/Corridas';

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
vi.mock('../../components/mobility/LocalRideMap', () => {
  const Map = ({ points, route = [] }: { points: { label?: string }[]; route?: number[][] }) =>
    <figure aria-label="Mapa do exemplo">{points.map((point) => point.label).join(' → ')}
      {route.length > 1 && <span>Traçado medido</span>}
    </figure>;
  return { default: Map, LocalRideMap: Map };
});

function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/corridas" element={<Corridas />} />
      <Route path="/atendimentos/:id/mobilidade" element={<Corridas />} />
      <Route path="/entrar" element={<h1>Entrar</h1>} />
    </Routes>
  </MemoryRouter>);
}

describe('entrada de mobilidade', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    session.isAuthenticated = false;
  });

  it('deixa o visitante escolher um trajeto, cotar e alterar o exemplo sem consultar o servidor', async () => {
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
    const map = await screen.findByRole('figure', { name: 'Mapa do exemplo' });
    expect(map).toHaveTextContent('Italianinho VB → Oggi Sorvetes');
    expect(map).toHaveTextContent('Traçado medido');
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
    const changedMap = screen.getByRole('figure', { name: 'Mapa do exemplo' });
    expect(changedMap).toHaveTextContent('Rua dos Alcatrazes, 114 → São João Águas');
    expect(changedMap).not.toHaveTextContent('Traçado medido');
    expect(readDashboard).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('mantém o acesso ao painel do motorista e às modalidades quando a cotação da conta está fechada', async () => {
    session.isAuthenticated = true;
    readDashboard.mockResolvedValue({ enabled: false, quote_enabled: false, quotes: [], rides: [] });
    open('/corridas');
    expect(await screen.findByText('Novas cotações estão indisponíveis neste ambiente.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ver modalidades e disponibilidade' })).toHaveAttribute('href', '/corridas/modalidades');
    expect(screen.getByRole('link', { name: 'Sou motorista' })).toHaveAttribute('href', '/corridas/motorista');
    expect(readDashboard).toHaveBeenCalledTimes(1);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('mantém a autenticação para o transporte de um atendimento', async () => {
    open('/atendimentos/123/mobilidade');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible();
    expect(readDashboard).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
