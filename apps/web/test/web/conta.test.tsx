import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_MESSAGES } from '../../lib/errors';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CONSENT_VERSIONS } from '../../config/legal';
import { aceites, conta } from '../../copy/cliente/conta';
import { setDeviceChoice } from '../../lib/uiMode';
import { onOldScreens } from '../fixtures/telasAntigas';
import { clearBrowserPush, fakeBrowserPush } from '../platform/pushFakes';
import { profileRow, type FakeSupabase, type TableCall } from './fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider, useAuth } = await import('../../contexts/AuthContext');
const { default: Conta } = await import('../../pages/conta/Conta');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const { deleteMyAccount } = await import('../../services/account');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';

/** What the demo screens (Navbar, Dashboard) read from the context. */
const DemoProbe = () => {
  const auth = useAuth();
  return (
    <p>
      persona={auth.user.name}; conta={auth.mode === 'backend' ? auth.authUser?.email : '-'}
    </p>
  );
};

const Address = () => {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
};

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/conta" element={<Conta />} />
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/" element={<p>Início</p>} />
          <Route path="/demo" element={<DemoProbe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

describe('/conta with a backend (simulated Supabase client)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    fake.reset();
    fake.tables = {
      profiles: () => ({ data: profileRow(USER_ID), error: null }),
      providers: () => ({ data: null, error: null }),
      consents: (call: TableCall) =>
        call.op === 'insert'
          ? { data: { id: 'c-new', at: '2030-01-01T12:00:00Z', ...(call.payload as object) }, error: null }
          : { data: [], error: null },
    };
    fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
  });

  /** Leaving costs a new code, so the button asks first. */
  const leave = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Sair da conta' }));
    const dialog = await screen.findByRole('dialog', { name: 'Quer sair da conta?' });
    await user.click(within(dialog).getByRole('button', { name: 'Sair' }));
  };

  it('sends visitors to /entrar, and brings them back to where they were going', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/conta#excluir']}>
          <Routes>
            <Route path="/conta" element={<Conta />} />
            <Route path="/entrar" element={<Address />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText('/entrar?next=%2Fconta%23excluir')).toBeInTheDocument();
  });

  it('asks for the word before deleting the account, and says so when it is missing', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    sessionStorage.setItem('workeasy:pedido-rascunho', JSON.stringify({ description: 'Faxina na casa da Maria' }));
    const user = userEvent.setup();
    renderAt('/conta');

    expect(await screen.findByRole('heading', { name: 'Minha conta' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Nome completo')).toHaveValue('Maria Teste');
    expect(screen.getByText(/lei fiscal obriga/)).toBeInTheDocument();
    expect(screen.getByText(/Não dá para desfazer/)).toBeInTheDocument();
    // What happens to the shifts, the reports and the rest is one tap away, in the public page
    expect(screen.getByRole('link', { name: 'Ver tudo o que acontece' })).toHaveAttribute('href', '/excluir-conta');

    const button = screen.getByRole('button', { name: /Excluir minha conta/ });
    const input = screen.getByLabelText(/Para confirmar, digite EXCLUIR/);
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Digite EXCLUIR para confirmar.');
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription('Digite EXCLUIR para confirmar.');
    await user.type(input, 'sair');
    await user.click(button);
    expect(fake.functionCalls).toEqual([]);

    // The keyboard of a phone writes "Excluir " as easily as "EXCLUIR"; the server always gets the exact word
    await user.clear(input);
    await user.type(input, 'Excluir ');
    await user.click(button);

    expect(await screen.findByText('Conta excluída')).toBeInTheDocument();
    expect(sessionStorage.getItem('workeasy:pedido-rascunho')).toBeNull();
    expect(fake.functionCalls).toEqual([{ name: 'account-delete', body: { confirm: 'EXCLUIR' } }]);
    await waitFor(() => expect(fake.authCalls.some(c => c.method === 'signOut')).toBe(true));
  });

  it('keeps the demo persona for the demo screens, apart from the real account', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    renderAt('/demo');
    expect(await screen.findByText('persona=Maria Cliente; conta=maria@example.com')).toBeInTheDocument();
  });

  it('saves the phone in E.164 and shows it formatted', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.tables.profiles = (call: TableCall) =>
      call.op === 'update'
        ? { data: profileRow(USER_ID, call.payload as Record<string, unknown>), error: null }
        : { data: profileRow(USER_ID, { phone: '+5511987654321' }), error: null };
    const user = userEvent.setup();
    renderAt('/conta');
    const phone = await screen.findByLabelText('Celular com DDD');
    expect(phone).toHaveValue('(11) 98765-4321');

    await user.clear(phone);
    await user.type(phone, 'meu número');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Confira o número de telefone informado');
    expect(fake.tableCalls.some(c => c.table === 'profiles' && c.op === 'update')).toBe(false);

    await user.clear(phone);
    await user.type(phone, '(21) 99876-5432');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Pronto, dados salvos.')).toBeInTheDocument();
    const update = fake.tableCalls.find(c => c.table === 'profiles' && c.op === 'update');
    expect(update?.payload).toMatchObject({ phone: '+5521998765432' });
  });

  it('asks for the terms on /conta when they were never recorded (e.g. sign-in by e-mail link)', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    renderAt('/conta');
    expect(await screen.findByRole('heading', { name: 'Antes de continuar' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Li e aceito/ })).not.toBeChecked();
    // LGPD rights do not depend on accepting: export and deletion stay available
    expect(screen.getByRole('button', { name: /Baixar meus dados/ })).toBeInTheDocument();
  });

  it('keeps an account without the declaration of 18 years at the gate until it makes it', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    // Terms and privacy were accepted in their current versions; the declaration of age was never made
    const history: Array<Record<string, unknown>> = [
      { id: 'c-terms', user_id: USER_ID, purpose: 'terms', version: CONSENT_VERSIONS.terms, granted: true, at: '2030-01-01T10:00:00Z' },
      { id: 'c-privacy', user_id: USER_ID, purpose: 'privacy', version: CONSENT_VERSIONS.privacy, granted: true, at: '2030-01-01T10:00:00Z' },
    ];
    fake.tables.consents = (call: TableCall) => {
      if (call.op !== 'insert') return { data: history, error: null };
      const row = { id: 'c-new', at: '2030-01-02T10:00:00Z', ...(call.payload as object) };
      history.unshift(row);
      return { data: row, error: null };
    };
    const user = userEvent.setup();
    renderAt('/conta');
    const box = await screen.findByRole('checkbox', { name: 'Declaro que tenho 18 anos completos.' });
    expect(screen.queryByRole('checkbox', { name: /Li e aceito/ })).not.toBeInTheDocument();
    const accept = screen.getByRole('button', { name: 'Aceitar e continuar' });
    await user.click(accept);
    expect(box).toHaveAccessibleDescription('Marque esta caixa para continuar.');
    expect(fake.tableCalls.filter(c => c.table === 'consents' && c.op === 'insert')).toEqual([]);
    await user.click(box);
    await user.click(accept);

    // The question goes away, and the page already lists the new record
    expect(await screen.findByText('Tenho 18 anos completos')).toBeInTheDocument();
    expect(accept).not.toBeInTheDocument();
    const inserts = fake.tableCalls.filter(c => c.table === 'consents' && c.op === 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0].payload).toMatchObject({ purpose: 'age_declaration', granted: true, version: CONSENT_VERSIONS.age_declaration });
  });

  it('clears the request draft on sign-out', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    sessionStorage.setItem('workeasy:pedido-rascunho', JSON.stringify({ description: 'Faxina na casa da Maria' }));
    const user = userEvent.setup();
    renderAt('/conta');
    // "Ficar" changes nothing
    await user.click(await screen.findByRole('button', { name: 'Sair da conta' }));
    await user.click(screen.getByRole('button', { name: 'Ficar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fake.authCalls.some(c => c.method === 'signOut')).toBe(false);

    await leave(user);
    expect(await screen.findByText('Início')).toBeInTheDocument();
    expect(sessionStorage.getItem('workeasy:pedido-rascunho')).toBeNull();
  });

  it('stops the notices of this device before signing out (FD-10)', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.rpcs.register_device = () => ({ data: false, error: null });
    const push = fakeBrowserPush('granted');
    await push.subscribe({ applicationServerKey: new Uint8Array(65) });
    localStorage.setItem('we-avisos', JSON.stringify({ user: USER_ID, at: Date.now() }));
    const user = userEvent.setup();
    renderAt('/conta');
    await leave(user);
    expect(await screen.findByText('Início')).toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name === 'register_device').map(call => call.args?.p_enable)).toEqual([false]);
    expect([push.subscription, localStorage.getItem('we-avisos')]).toEqual([null, null]);
    clearBrowserPush();
  });

  it('refuses to call account-delete without the confirmation word', async () => {
    await expect(deleteMyAccount('excluir')).rejects.toMatchObject({ code: 'invalid_input' });
    expect(fake.functionCalls).toEqual([]);
  });

  it('takes back an optional permission as a new history row, and asks nothing the person never answered', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.tables.consents = (call: TableCall) =>
      call.op === 'insert'
        ? { data: { id: 'c-new', at: '2030-01-02T12:00:00Z', ...(call.payload as object) }, error: null }
        : {
            data: [
              { id: 'c-1', user_id: USER_ID, purpose: 'marketing', version: CONSENT_VERSIONS.marketing, granted: true, at: '2030-01-01T12:00:00Z' },
              { id: 'c-2', user_id: USER_ID, purpose: 'terms', version: CONSENT_VERSIONS.terms, granted: true, at: '2030-01-01T12:00:00Z' },
            ],
            error: null,
          };
    const user = userEvent.setup();
    renderAt('/conta');
    const terms = (await screen.findByText('Termos de Uso', { selector: 'p' })).closest('li')!;
    expect(terms).toHaveTextContent('Aceito em 01/01/2030');
    expect(within(terms).getByRole('link', { name: 'Ler o texto' })).toHaveAttribute('href', '/termos');
    // The contract of use is not a permission to take back; leaving it is deleting the account
    expect(within(terms).queryByRole('button')).not.toBeInTheDocument();
    for (const never of ['Certidão de antecedentes', 'Localização', 'Ajuda com inteligência artificial']) expect(screen.queryByText(never)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retirar: Novidades e ofertas' }));
    await waitFor(() => {
      const insert = fake.tableCalls.find(c => c.table === 'consents' && c.op === 'insert');
      expect(insert?.payload).toMatchObject({ purpose: 'marketing', granted: false });
      // the database fills user_id and grants insert only on purpose/version/granted
      expect(insert?.payload).not.toHaveProperty('user_id');
    });
    expect(fake.tableCalls.some(c => c.table === 'consents' && c.op === 'update')).toBe(false);
  });

  it('names every consent of the history, and never shows its internal code', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    const purposes = Object.keys(CONSENT_VERSIONS) as Array<keyof typeof CONSENT_VERSIONS>;
    fake.tables.consents = () => ({
      data: purposes.map((purpose, i) => ({
        id: `c-${i}`, user_id: USER_ID, purpose, version: CONSENT_VERSIONS[purpose], granted: true, at: '2030-01-01T12:00:00Z',
      })),
      error: null,
    });
    renderAt('/conta');

    const summary = await screen.findByText(`Ver o histórico completo (${purposes.length})`);
    const history = summary.closest('details')!;
    expect(history).toHaveTextContent('Tenho 18 anos completos, aceito');
    for (const purpose of purposes) expect(history).not.toHaveTextContent(purpose);
  });

  const headings = () => [...document.querySelectorAll('summary h2, summary h3')].map(heading => heading.textContent);
  const opened = () => [...document.querySelectorAll('details[open] > summary')].map(row => row.textContent);

  it('opens as a short list of closed rows, with every right two taps away (DD237)', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.rpcs.my_blocks = () => ({ data: [], error: null });
    renderAt('/conta');
    expect(await screen.findByText('Você ainda não aceitou nada.')).toBeInTheDocument();
    // Nobody blocked: not listed
    expect(headings()).toEqual(['Meus dados', 'Privacidade e excluir conta', 'O que eu aceitei', 'Baixar meus dados', 'Excluir minha conta']);
    expect(opened()).toEqual([]);
    expect(screen.getByRole('switch', { name: 'Letras e botões maiores' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('link', { name: 'Ajuda' })).toHaveAttribute('href', '/sac');
    expect(document.title).toBe('Minha conta | WorkEasy');
  });

  it('gives a way to try again when the personal data did not load', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    const works = fake.tables.profiles;
    fake.tables.profiles = () => ({ data: null, error: { message: 'boom', code: 'XX000' } });
    renderAt('/conta');
    expect(await screen.findByText(conta.semPerfil)).toBeInTheDocument();
    expect(screen.queryByLabelText('Nome completo')).not.toBeInTheDocument();
    fake.tables.profiles = works;
    await userEvent.click(screen.getByText('Meus dados'));
    await userEvent.click(screen.getByRole('button', { name: conta.tentar }));
    expect(await screen.findByLabelText('Nome completo')).toBeInTheDocument();
    expect(screen.queryByText(conta.semPerfil)).not.toBeInTheDocument();
  });

  it('opens the deletion for whoever comes from /excluir-conta, and nothing else', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    renderAt('/conta#excluir');
    expect(await screen.findByLabelText(/Para confirmar, digite EXCLUIR/)).toBeInTheDocument();
    expect(opened()).toEqual(['Privacidade e excluir conta', 'Excluir minha conta']);
  });

  it('asks for everything about the account at once, not one thing after the other', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.rpcs.care_access = () => ({ data: false, error: null });
    let arrive: () => void = () => undefined;
    const slow = new Promise<{ data: unknown; error: null }>(resolve => { arrive = () => resolve({ data: false, error: null }); });
    fake.rpcs.is_admin = () => slow as unknown as { data: unknown; error: null };
    renderAt('/conta');
    await waitFor(() => expect(fake.rpcCalls.map(call => call.name)).toEqual(expect.arrayContaining(['is_admin', 'care_access'])));
    expect(screen.queryByText('Meus dados')).not.toBeInTheDocument();
    arrive();
    expect(await screen.findByText('Meus dados')).toBeInTheDocument();
  });

  it('leads who works to their own requests only on the old screens, whose menus have no other way to them', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.tables.providers = () => ({ data: { id: 'prov-1', profile_id: USER_ID, status: 'approved', display_name: 'Maria' }, error: null });
    const simple = renderAt('/conta');
    expect(await screen.findByRole('button', { name: 'Sair da conta' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Meus pedidos' })).not.toBeInTheDocument();
    simple.unmount();

    setDeviceChoice('antiga');
    renderAt('/conta');
    expect(await screen.findByRole('link', { name: 'Meus pedidos' })).toHaveAttribute('href', '/pedidos');
  });

  it('lists the care line for whoever is in it, not for being an administrator (DD237)', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.rpcs.is_admin = () => ({ data: true, error: null });
    fake.rpcs.care_access = () => ({ data: false, error: null });
    const first = renderAt('/conta');
    expect(await screen.findByRole('link', { name: 'Administração' })).toHaveAttribute('href', '/admin');
    expect(screen.queryByRole('link', { name: 'Cuidado' })).not.toBeInTheDocument();
    expect(screen.queryByText(/os plantões marcados são cancelados/)).not.toBeInTheDocument();
    first.unmount();

    fake.rpcs.care_access = () => ({ data: true, error: null });
    renderAt('/conta');
    expect(await screen.findByRole('link', { name: 'Cuidado' })).toHaveAttribute('href', '/cuidado');
    // Other people count on the shifts of whoever is in the care line: the deletion says what happens to them
    expect(screen.getByText(/os plantões marcados são cancelados/)).toBeInTheDocument();
  });

  it('says what withdrawing the background-check consent does and does not do', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.tables.consents = () => ({
      data: [{ id: 'c-1', user_id: USER_ID, purpose: 'background_check', version: CONSENT_VERSIONS.background_check, granted: true, at: '2030-01-01T12:00:00Z' }],
      error: null,
    });
    renderAt('/conta');
    const row = (await screen.findByText('Certidão de antecedentes')).closest('li') as HTMLElement;
    expect(row).toHaveTextContent('Se você retirar, ela é apagada depois de 30 dias.');
    expect(row).not.toHaveTextContent('em até 30 dias');
    expect(row).toHaveTextContent('Até lá, quem já podia ver a certidão continua podendo.');
    expect(row).toHaveTextContent('Excluir a sua conta também apaga a certidão.');
  });

  it('says what is allowed again before a permission that was taken back is given', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.tables.consents = () => ({
      data: (['ai_assist', 'location', 'marketing', 'background_check'] as const).map((purpose, i) => ({
        id: `c-${i}`, user_id: USER_ID, purpose, version: CONSENT_VERSIONS[purpose], granted: false, at: '2030-01-01T12:00:00Z',
      })),
      error: null,
    });
    renderAt('/conta');
    for (const { titulo, deNovo } of [aceites.itens.ai_assist, aceites.itens.location, aceites.itens.marketing, aceites.itens.background_check]) {
      const row = (await screen.findByText(titulo)).closest('li') as HTMLElement;
      expect(row).toHaveTextContent(deNovo);
      expect(within(row).getByRole('button', { name: aceites.voltarQual(titulo) })).toBeInTheDocument();
    }
  });

  it('shows a clear message when the account export fails', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.functionsHandlers['account-export'] = () => ({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        message: 'non-2xx',
        context: new Response('{"ok":false,"error":{"code":"not_allowed","message":"Você não tem permissão para esta ação."}}', {
          status: 403,
        }),
      },
    });
    const user = userEvent.setup();
    renderAt('/conta');
    await user.click(await screen.findByRole('button', { name: /Baixar meus dados/ }));
    expect(await screen.findByText('Você não tem permissão para fazer isso.')).toBeInTheDocument();
  });

  it('says when part of the account export could not be read', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.functionsHandlers['account-export'] = () => ({
      data: { ok: true, data: { format: 'workeasy-lgpd-export', version: 1, data: {}, unavailable: ['payments'] } },
      error: null,
    });
    Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} });
    const user = userEvent.setup();
    renderAt('/conta');
    await user.click(await screen.findByRole('button', { name: /Baixar meus dados/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Uma parte dos seus dados ficou fora do arquivo/);
  });

  it('explains when account-delete says the confirmation is missing', async () => {
    fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
    fake.functionsHandlers['account-delete'] = () => ({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        message: 'non-2xx',
        context: new Response('{"ok":false,"error":{"code":"confirmation_required","message":"Envie a confirmação."}}', {
          status: 400,
        }),
      },
    });
    const user = userEvent.setup();
    renderAt('/conta');
    await user.type(await screen.findByLabelText(/Para confirmar, digite EXCLUIR/), 'EXCLUIR');
    await user.click(screen.getByRole('button', { name: /Excluir minha conta/ }));
    expect(await screen.findByText('Confira os dados informados e tente de novo.')).toBeInTheDocument();
    expect(screen.queryByText('Conta excluída')).not.toBeInTheDocument();
  });
});

describe('/entrar with a backend, the old form', () => {
  onOldScreens();
  beforeEach(() => {
    fake.reset();
    fake.tables = {
      profiles: () => ({ data: profileRow('user-otp'), error: null }),
      consents: (call: TableCall) =>
        call.op === 'insert' ? { data: { id: 'c', at: '2030-01-01T00:00:00Z', ...(call.payload as object) }, error: null } : { data: [], error: null },
    };
  });

  /** Both boxes of the sign-in screen: the terms and the declaration of 18 years or more. */
  const acceptBoxes = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('checkbox', { name: /Li e aceito/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Declaro que tenho 18 anos completos.' }));
  };

  it('signs in with an e-mail code and records terms, privacy and the declaration of 18 years', async () => {
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fconta');
    await user.type(await screen.findByLabelText('Seu e-mail'), ' Maria@Example.com ');
    const send = screen.getByRole('button', { name: 'Enviar código' });
    expect(send).toBeDisabled(); // no box checked yet
    await user.click(screen.getByRole('checkbox', { name: /Li e aceito/ }));
    expect(send).toBeDisabled(); // the declaration of 18 years is still missing
    await user.click(send);
    expect(fake.authCalls).toEqual([]);
    await user.click(screen.getByRole('checkbox', { name: 'Declaro que tenho 18 anos completos.' }));
    await user.click(send);
    expect(fake.authCalls[0]).toMatchObject({ method: 'signInWithOtp', args: { email: 'maria@example.com' } });

    // Pasted with a space in the middle, as some mail apps copy it
    await user.click(await screen.findByLabelText('Código'));
    await user.paste('123 456');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Minha conta' })).toBeInTheDocument();
    expect(fake.authCalls[1]).toMatchObject({ method: 'verifyOtp', args: { email: 'maria@example.com', token: '123456', type: 'email' } });
    const purposes = fake.tableCalls.filter(c => c.table === 'consents' && c.op === 'insert').map(c => (c.payload as { purpose: string }).purpose);
    expect(purposes).toEqual(['terms', 'privacy', 'age_declaration']);
    const age = fake.tableCalls.find(c => c.table === 'consents' && c.op === 'insert' && (c.payload as { purpose: string }).purpose === 'age_declaration');
    expect(age?.payload).toMatchObject({ granted: true, version: CONSENT_VERSIONS.age_declaration });
  });

  it('rejects an invalid phone or a landline before calling Supabase', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.click(await screen.findByRole('button', { name: /Celular/ }));
    const input = screen.getByLabelText('Seu celular com DDD');
    await user.type(input, '98765');
    await acceptBoxes(user);
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Confira o número de telefone informado');

    await user.clear(input);
    await user.type(input, '(11) 3456-7890');
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use um número de celular');
    expect(fake.authCalls).toEqual([]);
  });

  it('does not go on when recording the terms acceptance fails, and lets the user retry', async () => {
    let failInsert = true;
    fake.tables.consents = (call: TableCall) => {
      if (call.op !== 'insert') return { data: [], error: null };
      if (failInsert) return { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };
      return { data: { id: 'c', at: '2030-01-01T00:00:00Z', ...(call.payload as object) }, error: null };
    };
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fconta');
    await user.type(await screen.findByLabelText('Seu e-mail'), 'maria@example.com');
    await acceptBoxes(user);
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    await user.type(await screen.findByLabelText('Código'), '123456');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText(/não conseguimos registrar o aceite/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR_MESSAGES.network);
    expect(screen.queryByRole('heading', { name: 'Minha conta' })).not.toBeInTheDocument();

    failInsert = false;
    await user.click(screen.getByRole('button', { name: 'Tentar registrar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Minha conta' })).toBeInTheDocument();
  });
});
