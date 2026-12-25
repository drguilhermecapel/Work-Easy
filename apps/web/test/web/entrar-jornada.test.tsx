import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { profileRow, type FakeSupabase, type TableCall } from './fakeSupabase';

// The simple sign-in (plan SC-04): ui_journeys.cliente in opt_in and this device asked for the new screens
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const { default: Conta } = await import('../../pages/conta/Conta');
const { refreshPublicSettings } = await import('../../config/features');
const fake = supabase as unknown as FakeSupabase;

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/conta" element={<Conta />} />
          <Route path="/" element={<p>Página inicial</p>} />
          <Route path="/pedido" element={<p>Tela do pedido</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const fillAll = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await screen.findByLabelText('Seu e-mail'), 'pessoa@exemplo.invalid');
  await user.click(screen.getByRole('checkbox', { name: /Li e aceito/ }));
  await user.click(screen.getByRole('checkbox', { name: 'Declaro que tenho 18 anos completos.' }));
};

describe('simple sign-in (plan SC-04)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    localStorage.setItem('we-ui', 'nova');
    localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'opt_in' }));
    refreshPublicSettings();
    fake.reset();
    fake.tables = {
      platform_settings: () => ({ data: [{ key: 'ui_journeys', value: { cliente: 'opt_in' } }], error: null }),
      profiles: (call: TableCall) => ({ data: call.op === 'select' ? profileRow('user-1') : null, error: null }),
      providers: () => ({ data: null, error: null }),
      consents: (call: TableCall) =>
        call.op === 'insert' ? { data: { id: 'c', at: '2030-01-01T12:00:00Z', ...(call.payload as object) }, error: null } : { data: [], error: null },
    };
    fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
  });

  // The older blocks of both screens read at 16 px with 48 px buttons (components/ui/simpleScope.ts), only in the new journey
  it.each([
    ['nova', true],
    ['antiga', false],
  ])('sizes the sign-in and the account for the "%s" screens: %s', async (choice, scoped) => {
    localStorage.setItem('we-ui', choice);
    const inScope = (element: HTMLElement) => element.closest('[class*="--text-sm:1rem"]') !== null;
    const signIn = renderAt('/entrar');
    expect(inScope(await screen.findByLabelText('Seu e-mail'))).toBe(scoped);
    signIn.unmount();
    fake.session = { access_token: 't', user: { id: 'user-1', email: 'pessoa@exemplo.invalid' } };
    renderAt('/conta');
    expect(inScope(await screen.findByLabelText('Nome completo'))).toBe(scoped);
  });

  // Two pairs of the same links confused who was only trying to mark the box, and one of them left the form
  it('offers each legal text once, over the form, next to a box large enough for a finger', async () => {
    renderAt('/entrar');
    const box = await screen.findByRole('checkbox', { name: 'Li e aceito os Termos de Uso e a Política de Privacidade.' });
    expect(box).toHaveClass('h-6', 'w-6');
    expect(screen.getByRole('checkbox', { name: 'Declaro que tenho 18 anos completos.' })).toHaveClass('h-6', 'w-6');
    expect(screen.queryByRole('link', { name: 'Termos de Uso' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Política de Privacidade' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ler os Termos de Uso' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ler a Política de Privacidade' })).toBeInTheDocument();
  });

  it('keeps the links in the sentence on the old screen, which has no others', async () => {
    localStorage.setItem('we-ui', 'antiga');
    renderAt('/entrar');
    expect(await screen.findByRole('link', { name: 'Termos de Uso' })).toHaveAttribute('href', '/termos');
    expect(screen.getByRole('link', { name: 'Política de Privacidade' })).toHaveAttribute('href', '/privacidade');
  });

  it('never mutes the button: what is missing is said next to its field, and nothing is sent', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    const send = await screen.findByRole('button', { name: 'Enviar código' });
    expect(send).toBeEnabled();
    await user.click(send);
    const contact = screen.getByLabelText('Seu e-mail');
    expect(contact).toHaveAttribute('aria-invalid', 'true');
    expect(contact).toHaveAccessibleDescription('Digite seu e-mail.');
    expect(contact).toHaveFocus();
    await user.type(contact, 'pessoa@exemplo.invalid');
    await user.click(send);
    expect(screen.getByRole('checkbox', { name: /Li e aceito/ })).toHaveAccessibleDescription('Marque esta caixa para continuar.');
    expect(fake.authCalls).toEqual([]);
  });

  it('sends the code by itself on the sixth digit and goes back to where the person was', async () => {
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    const code = await screen.findByLabelText('Código');
    await user.click(code);
    await user.paste('123456');
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(fake.authCalls.map(call => call.method)).toEqual(['signInWithOtp', 'verifyOtp']);
    expect(sessionStorage.getItem('workeasy:entrar')).toBeNull();
  });

  it('goes to the home page, not the account, when there is no return address', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await user.type(await screen.findByLabelText('Código'), '123456');
    expect(await screen.findByText('Página inicial')).toBeInTheDocument();
  });

  it('keeps the code step and the contact after a reload, with a countdown before sending again', async () => {
    const user = userEvent.setup();
    const first = renderAt('/entrar');
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await screen.findByLabelText('Código');
    first.unmount();
    renderAt('/entrar');
    expect(await screen.findByLabelText('Código')).toBeInTheDocument();
    expect(screen.getByText('pessoa@exemplo.invalid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Não chegou\? Enviar de novo em \d+ s/ })).toBeDisabled();
  });

  it('says which request is waiting for the sign-in', async () => {
    sessionStorage.setItem('workeasy:pedido-rascunho', JSON.stringify({ occupationSlug: 'encanador' }));
    renderAt('/entrar?next=%2Fpedido');
    expect(await screen.findByText(/Falta só entrar para enviar seu pedido de Encanador/)).toBeInTheDocument();
  });

  it('opens the terms in a sheet on the same screen and gives the focus back', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    const open = await screen.findByRole('button', { name: 'Ler os Termos de Uso' });
    await user.click(open);
    expect(await screen.findByRole('dialog', { name: 'Termos de Uso' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(open).toHaveFocus();
  });
});
