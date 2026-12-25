import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverWaitlistCard } from '../../components/admin/DailyFunnel';
import { espera as t } from '../../copy/corrida/espera';
import { motorista } from '../../copy/corrida/motorista';
import { expectAccessibleScreen } from '../a11y/contract';
import { panel } from './fixtures';

// Plan QT-13: who wants to drive never ends on a screen that only says the module is off.
const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as { name: string; args?: Record<string, unknown> }[],
}));
const auth = vi.hoisted(() => ({ authUser: { id: 'driver-a' }, isAuthenticated: true, loading: false, mode: 'backend' }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      world.calls.push({ name, args });
      if (name === 'join_driver_waitlist') world.answers.my_driver_waitlist = { open: true, entry: { uf: args?.p_uf, city: args?.p_city, has_vehicle: args?.p_has_vehicle } };
      if (name === 'leave_driver_waitlist') world.answers.my_driver_waitlist = { open: true, entry: null };
      const answer = world.answers[name];
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer ?? null, error: null };
    },
  }),
}));
const { default: DriveMode } = await import('../../pages/motorista/DriveMode');
const { default: Signup } = await import('../../pages/motorista/Signup');
const { default: Motorista } = await import('../../pages/mobilidade/Motorista');

const open = (at: string) => render(<MemoryRouter initialEntries={[at]}><Routes>
  <Route path="/motorista" element={<DriveMode />} /><Route path="/motorista/cadastro" element={<Signup />} />
  <Route path="/corridas/motorista" element={<Motorista />} />
</Routes></MemoryRouter>);
const title = (name: string) => screen.findByRole('heading', { level: 2, name });

beforeEach(() => {
  localStorage.clear();
  Object.assign(world, { calls: [], answers: {
    ride_dashboard: panel({ enabled: false, simulation: false, driver: null }), my_driver_waitlist: { open: true, entry: null } } });
});

describe('lista de espera de quem quer dirigir', () => {
  it.each(['/motorista', '/motorista/cadastro'])('aparece em %s com as corridas fechadas', async at => {
    open(at);
    expect(await title(t.titulo)).toBeVisible();
    expect(screen.queryByText(motorista.desligado)).toBeNull();
    expectAccessibleScreen();
  });

  it('no painel completo, toma o lugar da frase de corridas fechadas', async () => {
    open('/corridas/motorista');
    expect(await title(t.titulo)).toBeVisible();
    expect(screen.queryByText(motorista.desligado)).toBeNull();
  });

  it('entra com uma resposta só, vê a cidade, muda e sai', async () => {
    open('/motorista');
    await title(t.titulo);
    const join = screen.getByRole('button', { name: t.entrar });
    // Too early: it says what is missing, and nothing leaves
    fireEvent.click(join);
    expect(screen.getByText(t.faltaCarro)).toBeVisible();
    expect(screen.getByRole('radio', { name: t.sim })).toHaveFocus();
    expect(world.calls.some(call => call.name === 'join_driver_waitlist')).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: t.sim }));
    fireEvent.click(join);
    const waiting = await title(t.naLista('São Paulo'));
    await waitFor(() => expect(waiting).toHaveFocus());
    expect(world.calls).toContainEqual({ name: 'join_driver_waitlist', args: { p_uf: 'SP', p_city: 'São Paulo', p_has_vehicle: true } });
    expect(screen.getByRole('link', { name: t.enquanto })).toHaveAttribute('href', '/pro/cadastro');

    fireEvent.click(screen.getByRole('button', { name: t.mudar }));
    expect(screen.getByRole('radio', { name: t.sim })).toBeChecked();
    fireEvent.change(screen.getByLabelText(t.cidade), { target: { value: ' Cidade de Teste ' } });
    fireEvent.click(screen.getByRole('button', { name: t.entrar }));
    await title(t.naLista('Cidade de Teste'));

    fireEvent.click(screen.getByRole('button', { name: t.sair }));
    expect(await title(t.titulo)).toBeVisible();
  });

  it('uma falha é dita e as respostas ficam', async () => {
    world.answers.join_driver_waitlist = new Error('invalid_input');
    open('/motorista');
    await title(t.titulo);
    fireEvent.click(screen.getByRole('radio', { name: t.nao }));
    // The fake answers the reading as if it had been saved; the screen must not believe it
    fireEvent.click(screen.getByRole('button', { name: t.entrar }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('radio', { name: t.nao })).toBeChecked();
  });

  it.each(['/motorista', '/motorista/cadastro'])('com a chave desligada, %s diz que ainda não abrimos e oferece outro caminho', async at => {
    world.answers.my_driver_waitlist = { open: false, entry: null };
    open(at);
    expect(await screen.findByText(motorista.fechado.texto)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: motorista.titulo })).toBeVisible();
    // Who is already signed in is not asked to sign in, nor to repeat a question that has one answer
    expect(screen.getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      [motorista.fechado.servicos, '/pro/cadastro'], [motorista.fechado.inicio, '/'],
    ]);
    expect(screen.queryByRole('button')).toBeNull();
    expectAccessibleScreen();
  });

  it('sem conseguir ler a lista, a resposta fica e dá para tentar de novo', async () => {
    world.answers.my_driver_waitlist = new Error('Failed to fetch');
    open('/motorista');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByText(motorista.fechado.texto)).toBeVisible();
    world.answers.my_driver_waitlist = { open: true, entry: null };
    fireEvent.click(screen.getByRole('button', { name: motorista.tentar }));
    expect(await title(t.titulo)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('com a chave desligada, o painel completo diz que as corridas não estão abertas', async () => {
    world.answers.my_driver_waitlist = { open: false, entry: null };
    open('/corridas/motorista');
    expect(await screen.findByText(motorista.desligado)).toBeVisible();
    expect(document.body).not.toHaveTextContent(/módulo|ambiente/i);
  });

  it('quem já está na lista continua vendo e pode sair com a chave desligada', async () => {
    world.answers.my_driver_waitlist = { open: false, entry: { uf: 'SP', city: 'São Paulo', has_vehicle: false } };
    open('/motorista');
    expect(await title(t.naLista('São Paulo'))).toBeVisible();
    expect(screen.queryByRole('button', { name: t.mudar })).toBeNull();
    expect(screen.getByRole('button', { name: t.sair })).toBeVisible();
  });

  it('com as corridas abertas ou para quem já é motorista, não aparece', async () => {
    world.answers.ride_dashboard = panel({ driver: null });
    const first = open('/motorista');
    expect(await screen.findByRole('heading', { level: 1, name: motorista.cadastro.titulo })).toBeVisible();
    first.unmount();
    world.answers.ride_dashboard = panel({ enabled: false });
    open('/motorista');
    expect(await screen.findByText(motorista.desligado)).toBeVisible();
    expect(screen.queryByText(motorista.fechado.texto)).toBeNull();
    world.answers.ride_dashboard = panel();
    fireEvent.click(screen.getByRole('button', { name: motorista.tentar }));
    expect(await screen.findByRole('heading', { level: 1, name: motorista.offline.titulo })).toBeVisible();
    expect(world.calls.filter(call => call.name === 'my_driver_waitlist')).toEqual([]);
  });
});

it('a administração vê quantos esperam por cidade', async () => {
  world.answers.admin_driver_waitlist_summary = [{ uf: 'SP', city_name: 'São Paulo', waiting: 7, with_vehicle: 5 }];
  render(<DriverWaitlistCard />);
  const row = within(await screen.findByRole('row', { name: /São Paulo \(SP\)/ }));
  expect(row.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['7', '5']);
});
