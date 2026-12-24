import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { profileRow, type FakeSupabase } from '../web/fakeSupabase';
import { cidade as t } from '../../copy/cliente/cidade';

// The city question of plan SC-07: a visitor only adds 1 to the city; the waiting list needs an account.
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
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<CityInterest />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

type User = ReturnType<typeof userEvent.setup>;

const answer = async (user: User, uf: string, city: string) => {
  await user.click(await screen.findByRole('button', { name: t.abrir }));
  await user.click(screen.getByRole('button', { name: new RegExp(t.estado) }));
  await user.click(await screen.findByRole('button', { name: uf }));
  await user.type(screen.getByLabelText(t.cidade), city);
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
    join_city_waitlist: args => ({ data: { uf: args?.p_uf, city_slug: 'x', served: false, created: true }, error: null }),
  };
});

describe('city question (plan SC-07)', () => {
  it('a visitor registers the city without an account and is told the truth', async () => {
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'Minas Gerais (MG)', 'Belo Horizonte');
    expect(await screen.findByText(t.honesto)).toBeInTheDocument();
    expect(calls('register_city_interest').map(call => call.args)).toEqual([{ p_uf: 'MG', p_city: 'Belo Horizonte' }]);
    expect(calls('join_city_waitlist')).toHaveLength(0);
    expect(screen.getByRole('link', { name: t.entrar })).toHaveAttribute('href', '/entrar?next=%2F');
  });

  it('recognizes the city served today', async () => {
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'São Paulo (SP)', 'São Paulo');
    expect(await screen.findByText(t.servida)).toBeInTheDocument();
  });

  it('with an account, joins the waiting list of the city', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    const user = userEvent.setup();
    renderPanel();
    await answer(user, 'Paraná (PR)', 'Curitiba');
    await user.click(await screen.findByRole('button', { name: t.avisar }));
    expect(await screen.findByText(t.avisado('Curitiba'))).toBeInTheDocument();
    expect(calls('join_city_waitlist').map(call => call.args)).toEqual([{ p_uf: 'PR', p_city: 'Curitiba' }]);
  });

  it('coming back from sign-in goes to the waiting list without counting the city twice', async () => {
    const user = userEvent.setup();
    const first = renderPanel();
    await answer(user, 'Bahia (BA)', 'Salvador');
    await screen.findByText(t.honesto);
    first.unmount();

    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    renderPanel();
    await user.click(await screen.findByRole('button', { name: t.avisar }));
    expect(await screen.findByText(t.avisado('Salvador'))).toBeInTheDocument();
    expect(calls('register_city_interest')).toHaveLength(1);
  });
});
