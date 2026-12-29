import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leitura } from '../../copy/corrida/leitura';
import { motorista as t } from '../../copy/corrida/motorista';
import { setDeviceChoice } from '../../lib/uiMode';
import { forgetRideNetwork, WAIT_MS } from '../../lib/useRideNetwork';
import DriverArea from '../../pages/motorista/DriverArea';
import { expectAccessibleScreen } from '../a11y/contract';
import { leg, offer, panel, ride } from './fixtures';

// The three addresses of the driver lead to one simple screen (DD204, DD235). The full panel opens when it is asked
// for, and no pair of them sends a person back and forth.
const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as string[],
  mode: 'on',
  auth: { authUser: { id: 'driver-a' } as { id: string } | null, isAuthenticated: true, loading: false, mode: 'backend' },
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => world.auth }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: async () => ({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, motorista: world.mode } }) };
});
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string) => {
      world.calls.push(name);
      const answer = await world.answers[name];
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer ?? null, error: null };
    },
  }),
}));

/** Every address the person passed through, in order. */
let passed: string[] = [];
const Where = () => {
  const { pathname, search } = useLocation();
  if (passed.at(-1) !== pathname + search) passed.push(pathname + search);
  return null;
};
const open = (at: string) => render(<MemoryRouter initialEntries={[at]}><Where /><Routes>
  <Route path="/motorista" element={<DriverArea />} />
  <Route path="/motorista/cadastro" element={<DriverArea screen="cadastro" />} />
  <Route path="/corridas/motorista" element={<DriverArea screen="painel" />} />
  <Route path="/entrar" element={<p>entrar</p>} />
</Routes></MemoryRouter>);
const full = () => screen.findByRole('heading', { level: 1, name: 'Painel do motorista' });
const settled = () => new Promise(resolve => setTimeout(resolve, 50));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetRideNetwork();
  passed = [];
  Object.assign(world, { mode: 'on', calls: [], answers: { ride_dashboard: panel(), ride_network_open: false } });
  Object.assign(world.auth, { authUser: { id: 'driver-a' }, isAuthenticated: true, mode: 'backend' });
});

describe('os endereços do motorista', () => {
  it('o primeiro endereço abre a tela simples', async () => {
    open('/corridas/motorista');
    expect(await screen.findByRole('heading', { level: 1, name: t.offline.titulo })).toBeVisible();
    expect(passed).toEqual(['/corridas/motorista', '/motorista']);
  });

  it('o que um aviso pediu para abrir segue junto', async () => {
    world.answers.ride_dashboard = panel({ rides: [ride(leg('cancelled'))] }, { online: true });
    const first = open('/corridas/motorista?corrida=leg-1');
    expect(await screen.findByText(t.passageiroCancelou)).toBeVisible();
    expect(passed.slice(0, 2)).toEqual(['/corridas/motorista?corrida=leg-1', '/motorista?corrida=leg-1']);
    first.unmount();
    passed = [];
    world.answers.ride_dashboard = panel({ offers: [offer({ expires_at: new Date(Date.now() + 20_000).toISOString() })] }, { online: true });
    open('/corridas/motorista?oferta=leg-1');
    expect(await screen.findByRole('button', { name: t.oferta.aceitar })).toBeVisible();
    expect(passed.slice(0, 2)).toEqual(['/corridas/motorista?oferta=leg-1', '/motorista?oferta=leg-1']);
  });

  it('"Abrir o painel completo" abre o painel, e ele fica aberto', async () => {
    open('/motorista');
    fireEvent.click(await screen.findByText(t.mais.titulo));
    fireEvent.click(screen.getByRole('link', { name: t.mais.completo }));
    expect(await full()).toBeVisible();
    await settled();
    expect(passed).toEqual(['/motorista', '/corridas/motorista?completo=1']);
  });
});

describe('a resposta antes da conta', () => {
  beforeEach(() => { Object.assign(world.auth, { authUser: null, isAuthenticated: false }); });

  it.each(['/motorista', '/motorista/cadastro', '/corridas/motorista'])('com as corridas fechadas, quem não entrou lê isso em %s e tem outro caminho', async at => {
    open(at);
    expect(await screen.findByText(t.fechado.texto)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: t.titulo })).toBeVisible();
    expect(screen.getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      [t.fechado.servicos, '/pro/cadastro'], [t.fechado.inicio, '/'], [t.fechado.jaSou, '/entrar?next=%2Fmotorista'],
    ]);
    // Nothing to repeat: the same question would have the same answer
    expect(screen.queryByRole('button')).toBeNull();
    expect(world.calls).toEqual(['ride_network_open', 'driver_waitlist_open']);
    expectAccessibleScreen();
  });

  it('com a lista de espera aberta, o visitante sabe antes de entrar', async () => {
    world.answers.driver_waitlist_open = true;
    open('/motorista');
    expect(await screen.findByRole('link', { name: t.fechado.entrarNaLista })).toHaveAttribute('href', '/entrar?next=%2Fmotorista');
    expectAccessibleScreen();
  });

  it('o aviso tocado por um motorista que saiu da conta continua no endereço da entrada', async () => {
    open('/motorista?corrida=leg-1');
    expect(await screen.findByRole('link', { name: t.fechado.jaSou })).toHaveAttribute('href', '/entrar?next=%2Fmotorista%3Fcorrida%3Dleg-1');
  });

  it('sem resposta do servidor, diz e tenta de novo; com as corridas abertas, pede a conta e volta para cá', async () => {
    world.answers.ride_network_open = new Error('network');
    open('/motorista/cadastro');
    expect(await screen.findByRole('alert')).toHaveTextContent(leitura.falhou);
    expect(screen.queryByText(t.fechado.texto)).toBeNull();
    expectAccessibleScreen();
    world.answers.ride_network_open = true;
    fireEvent.click(screen.getByRole('button', { name: leitura.tentar }));
    expect(await screen.findByText('entrar')).toBeVisible();
    expect(passed.at(-1)).toBe('/entrar?next=%2Fmotorista%2Fcadastro');
  });

  it('espera a resposta por no máximo 8 segundos', async () => {
    world.answers.ride_network_open = new Promise(() => undefined);
    vi.useFakeTimers();
    try {
      open('/motorista');
      await act(() => vi.advanceTimersByTimeAsync(WAIT_MS - 100));
      expect(screen.queryByRole('alert')).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(screen.getByRole('alert')).toHaveTextContent(leitura.falhou);
      expect(screen.getByRole('button', { name: leitura.tentar })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('com as telas de antes', () => {
  it.each(['/motorista', '/motorista/cadastro', '/corridas/motorista'])('?ui=antiga: %s abre o painel, sem ida e volta', async at => {
    setDeviceChoice('antiga');
    open(at);
    expect(await full()).toBeVisible();
    await settled();
    expect(passed).toEqual(at === '/corridas/motorista' ? [at] : [at, '/corridas/motorista?completo=1']);
  });

  it('desligadas no servidor, um aparelho que já sabe disso não lê nada antes de abrir o painel', async () => {
    world.mode = 'off';
    localStorage.setItem('we-ui-journeys-2', JSON.stringify({ motorista: 'off' }));
    Object.assign(world.auth, { authUser: null, isAuthenticated: false });
    open('/motorista');
    expect(await screen.findByText('entrar')).toBeVisible();
    expect(passed).toEqual(['/motorista', '/corridas/motorista?completo=1', '/entrar?next=%2Fcorridas%2Fmotorista%3Fcompleto%3D1']);
    expect(world.calls).toEqual([]);
  });

  it('desligadas no servidor numa primeira visita, a tela para no painel', async () => {
    world.mode = 'off';
    open('/corridas/motorista');
    expect(await full()).toBeVisible();
    await settled();
    expect(passed).toEqual(['/corridas/motorista', '/motorista', '/corridas/motorista?completo=1']);
  });
});
