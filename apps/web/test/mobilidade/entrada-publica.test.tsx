import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Corridas from '../../pages/mobilidade/Corridas';

const readDashboard = vi.hoisted(() => vi.fn());
vi.mock('../../services/rides', async importOriginal => {
  const original = await importOriginal<typeof import('../../services/rides')>();
  return { ...original, getRideDashboard: readDashboard };
});
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', isAuthenticated: false, loading: false }),
}));
vi.mock('../../components/mobility/LocalRideMap', () => ({
  default: () => <figure>Mapa do exemplo</figure>,
  LocalRideMap: () => <figure>Mapa do exemplo</figure>,
}));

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
  it('mostra um trajeto de exemplo ao visitante sem consultar corridas da conta', async () => {
    open('/corridas');
    expect(await screen.findByRole('heading', { name: 'Para onde vamos?' })).toBeVisible();
    expect(screen.getByText('Trajeto de exemplo')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Entrar para consultar corridas' }))
      .toHaveAttribute('href', '/entrar?next=%2Fcorridas');
    expect(readDashboard).not.toHaveBeenCalled();
  });

  it('mantém a autenticação para o transporte de um atendimento', async () => {
    open('/atendimentos/123/mobilidade');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible();
    expect(readDashboard).not.toHaveBeenCalled();
  });
});
