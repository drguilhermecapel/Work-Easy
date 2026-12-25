import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expectAccessibleScreen } from '../a11y/contract';
import { profileRow, type FakeSupabase } from '../web/fakeSupabase';
import { cidade as t } from '../../copy/cliente/cidade';

// The city question of plan SC-07: anyone only adds 1 to the city, and the conversation ends there. No account is
// asked for, because nobody sends the notice it would be for.
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: CityInterest } = await import('../../components/cliente/CityInterest');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';

const renderPanel = () =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <CityInterest />
      </MemoryRouter>
    </AuthProvider>,
  );

type User = ReturnType<typeof userEvent.setup>;

const fill = async (user: User, uf: string, city: string) => {
  await user.click(await screen.findByRole('button', { name: t.abrir }));
  await user.click(screen.getByRole('button', { name: new RegExp(t.estado) }));
  await user.click(await screen.findByRole('button', { name: uf }));
  await user.type(screen.getByLabelText(t.cidade), city);
};
const answer = async (user: User, uf: string, city: string) => {
  await fill(user, uf, city);
  await user.click(screen.getByRole('button', { name: t.registrar }));
};

const calls = (name: string) => fake.rpcCalls.filter(call => call.name === name);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  fake.tables = { profiles: () => ({ data: profileRow(USER_ID), error: null }) };
  fake.rpcs = {
    is_admin: () => ({ data: false, error: null }),
    register_city_interest: args => ({
      data: { uf: args?.p_uf, city_slug: 'x', served: args?.p_uf === 'SP' && args?.p_city === 'São Paulo' },
      error: null,
    }),
  };
});

describe('city question (plan SC-07)', () => {
  it('a visitor registers the city without an account, is told the truth and closes the box', async () => {
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'Minas Gerais (MG)', 'Belo Horizonte');
    const told = await screen.findByText(t.honesto);
    expect(told).toHaveFocus();
    expect(calls('register_city_interest').map(call => call.args)).toEqual([{ p_uf: 'MG', p_city: 'Belo Horizonte' }]);
    // The conversation ends there: nothing else to fill, and no way to an account
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([t.fechar]);
    await user.click(screen.getByRole('button', { name: t.fechar }));
    expect(screen.getByRole('button', { name: t.abrir })).toHaveFocus();
    expect(screen.queryByText(t.honesto)).not.toBeInTheDocument();
  });

  it('ends the same way with an account: no waiting list is joined', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'Paraná (PR)', 'Curitiba');
    expect(await screen.findByText(t.honesto)).toBeInTheDocument();
    expect(calls('register_city_interest')).toHaveLength(1);
    expect(calls('join_city_waitlist')).toHaveLength(0);
  });

  it('recognizes the city served today', async () => {
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'São Paulo (SP)', 'São Paulo');
    expect(await screen.findByText(t.servida)).toBeInTheDocument();
    expect(screen.queryByText(t.honesto)).not.toBeInTheDocument();
  });

  it('counts the city once on a double tap', async () => {
    const user = userEvent.setup();
    renderPanel();
    await fill(user, 'Bahia (BA)', 'Salvador');
    await user.dblClick(screen.getByRole('button', { name: t.registrar }));
    await screen.findByText(t.honesto);
    expect(calls('register_city_interest')).toHaveLength(1);
  });

  it('registers with Enter, without answering the form around it', async () => {
    const around = vi.fn((event: React.FormEvent) => event.preventDefault());
    const user = userEvent.setup();
    render(
      <AuthProvider>
        <MemoryRouter>
          <form onSubmit={around}>
            <CityInterest />
            <button type="submit">Continuar</button>
          </form>
        </MemoryRouter>
      </AuthProvider>,
    );
    await fill(user, 'Ceará (CE)', 'Fortaleza{Enter}');
    expect(await screen.findByText(t.honesto)).toBeInTheDocument();
    expect(calls('register_city_interest').map(call => call.args)).toEqual([{ p_uf: 'CE', p_city: 'Fortaleza' }]);
    await user.click(screen.getByRole('button', { name: t.fechar }));
    expect(around).not.toHaveBeenCalled();
    expect(document.querySelectorAll('form')).toHaveLength(1);
  });

  it('tells the screen around it while it is open, also when the screen goes away', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    const view = render(<CityInterest onOpen={onOpen} />);
    expect(onOpen).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: t.abrir }));
    expect(onOpen).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: t.fechar }));
    expect(onOpen).toHaveBeenLastCalledWith(false);
    await user.click(screen.getByRole('button', { name: t.abrir }));
    view.unmount();
    expect(onOpen.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it('says next to each field what is missing and takes the focus to the first one', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: t.abrir }));
    expect(screen.getByRole('heading', { name: t.titulo })).toHaveFocus();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: t.registrar }));
    const uf = screen.getByRole('button', { name: new RegExp(t.estado) });
    expect(uf).toHaveFocus();
    expect(uf).toHaveAccessibleDescription(t.faltaEstado);
    expect(screen.getByLabelText(t.cidade)).toHaveAccessibleDescription(t.faltaCidade);
    expectAccessibleScreen();
    await user.click(uf);
    await user.click(await screen.findByRole('button', { name: 'Goiás (GO)' }));
    await user.click(screen.getByRole('button', { name: t.registrar }));
    expect(screen.getByLabelText(t.cidade)).toHaveFocus();
    expect(calls('register_city_interest')).toHaveLength(0);
  });

  it('says that it did not go through, keeps what was typed and tries again', async () => {
    const register = fake.rpcs.register_city_interest;
    fake.rpcs.register_city_interest = () => ({ data: null, error: { message: 'Failed to fetch' } });
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'Pará (PA)', 'Belém');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(t.cidade)).toHaveValue('Belém');
    fake.rpcs.register_city_interest = register;
    await user.click(screen.getByRole('button', { name: t.registrar }));
    expect(await screen.findByText(t.honesto)).toBeInTheDocument();
  });

  it('keeps nothing open for the next visit', async () => {
    const user = userEvent.setup();
    const first = renderPanel();
    await fill(user, 'Bahia (BA)', 'Salvador');
    first.unmount();
    renderPanel();
    expect(await screen.findByRole('button', { name: t.abrir })).toBeInTheDocument();
    expect(screen.queryByLabelText(t.cidade)).not.toBeInTheDocument();
  });
});
