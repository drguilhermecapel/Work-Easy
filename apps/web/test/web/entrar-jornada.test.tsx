import { lazy, Suspense } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profileRow, type FakeSupabase, type TableCall } from './fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: ToastProvider } = await import('../../components/ui/ToastProvider');
const { default: Conta } = await import('../../pages/conta/Conta');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const { refreshPublicSettings } = await import('../../config/features');
const { suggestEmail } = await import('../../lib/emailHint');
const { setDeviceChoice } = await import('../../lib/uiMode');
const fake = supabase as unknown as FakeSupabase;

const EMAIL = 'Qual é o seu e-mail?';
const CODE = 'Digite o código';
const TERMS = 'Li e aceito os Termos de Uso e a Política de Privacidade.';
const AGE = 'Declaro que tenho 18 anos completos.';

/** The phone's own "back" button, and two of the menu at the bottom of the screen. */
const Back = () => {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button>
      <Link to="/entrar">Entrar, no menu</Link>
      <Link to="/pedido">Pedir, no menu</Link>
    </>
  );
};

const renderAt = (path: string, state?: object) =>
  render(
    <AuthProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
          <Back />
          <Routes>
            <Route path="/entrar" element={<Entrar />} />
            <Route path="/pedido" element={<p>Tela do pedido</p>} />
            <Route path="/conta" element={<Conta />} />
            <Route path="/" element={<p>Página inicial</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </AuthProvider>,
  );

const consentRow = (purpose: string, version: string) => ({ id: `c-${purpose}`, user_id: 'user-1', purpose, version, granted: true, at: '2026-12-01T10:00:00Z' });

/** Consents of the account: what was accepted before, plus what the test accepts. */
const consentsWith = async (kind: 'none' | 'current' | 'older') => {
  const { CONSENT_VERSIONS } = await import('../../config/legal');
  const rows: Array<Record<string, unknown>> =
    kind === 'none'
      ? []
      : [
          consentRow('terms', kind === 'current' ? CONSENT_VERSIONS.terms : '2026-10-rascunho'),
          consentRow('privacy', kind === 'current' ? CONSENT_VERSIONS.privacy : '2026-10-rascunho'),
          consentRow('age_declaration', CONSENT_VERSIONS.age_declaration),
        ];
  fake.tables.consents = (call: TableCall) => {
    if (call.op !== 'insert') return { data: rows, error: null };
    const row = { id: `n-${rows.length}`, user_id: 'user-1', at: '2030-01-01T12:00:00Z', ...(call.payload as object) };
    rows.unshift(row);
    return { data: row, error: null };
  };
};

const recorded = () =>
  fake.tableCalls.filter(call => call.table === 'consents' && call.op === 'insert').map(call => (call.payload as { purpose: string }).purpose);
const sentCodes = () => fake.authCalls.filter(call => call.method === 'signInWithOtp').map(call => (call.args as { email: string }).email);

const askForCode = async (user: ReturnType<typeof userEvent.setup>, email = 'pessoa@exemplo.invalid') => {
  await user.type(await screen.findByLabelText(EMAIL), email);
  await user.click(screen.getByRole('button', { name: 'Receber código' }));
  return screen.findByLabelText(CODE);
};

describe('the sign-in, one question per screen (plan SC-04, DD237)', () => {
  beforeEach(async () => {
    // The entry that a test with the history of the browser left says nothing to the router in memory of the next one
    window.history.replaceState(null, '', '/');
    sessionStorage.clear();
    localStorage.clear();
    refreshPublicSettings();
    fake.reset();
    fake.tables = {
      platform_settings: () => ({ data: [], error: null }),
      profiles: (call: TableCall) => ({ data: call.op === 'select' ? profileRow('user-1') : null, error: null }),
      providers: () => ({ data: null, error: null }),
    };
    await consentsWith('current');
    fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
  });

  // Older blocks inside both screens read at 16 px with 48 px buttons (components/ui/simpleScope.ts)
  it('reads the sign-in and the account at the size of the simple screens', async () => {
    const inScope = (element: HTMLElement) => element.closest('[class*="--text-sm:1rem"]') !== null;
    const signIn = renderAt('/entrar');
    expect(inScope(await screen.findByLabelText(EMAIL))).toBe(true);
    signIn.unmount();
    fake.session = { access_token: 't', user: { id: 'user-1', email: 'pessoa@exemplo.invalid' } };
    renderAt('/conta');
    expect(inScope(await screen.findByLabelText('Nome completo'))).toBe(true);
  });

  it('asks only for the e-mail: no box, and one button that says what is missing', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    const email = await screen.findByLabelText(EMAIL);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Receber código' });
    expect(send).toBeEnabled();
    await user.click(send);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(/^Digite o seu e-mail\./);
    expect(email).toHaveFocus();

    // Without its ending the address is refused next to the field, what was typed stays, and nothing leaves the screen
    await user.type(email, 'joao.silva@provedor');
    await user.click(send);
    expect(email).toHaveAccessibleDescription(/^Falta uma parte do e-mail\. Exemplo: seunome@gmail\.com/);
    expect(email).toHaveValue('joao.silva@provedor');
    expect(email).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    expect(fake.authCalls).toEqual([]);
  });

  it('asks before sending a code to an address with a slip at the end', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await screen.findByLabelText(EMAIL), 'joao.silva@gmial.com');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    expect(await screen.findByRole('group', { name: 'Você quis dizer joao.silva@gmail.com?' })).toBeInTheDocument();
    expect(fake.authCalls).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Sim, corrigir' }));
    expect(await screen.findByLabelText(CODE)).toBeInTheDocument();
    expect(sentCodes()).toEqual(['joao.silva@gmail.com']);
  });

  it('sends to the address as typed when the person says it is right', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await screen.findByLabelText(EMAIL), 'joao.silva@gmail.co');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    await user.click(await screen.findByRole('button', { name: 'Não, está certo' }));
    expect(await screen.findByLabelText(CODE)).toBeInTheDocument();
    expect(sentCodes()).toEqual(['joao.silva@gmail.co']);
  });

  it('suggests only for clear slips, never for a provider that exists', () => {
    expect(suggestEmail(' Joao@GMIAL.com ')).toBe('joao@gmail.com');
    expect(suggestEmail('joao@gmail')).toBe('joao@gmail.com');
    expect(suggestEmail('joao@hotmail.con')).toBe('joao@hotmail.com');
    expect(suggestEmail('joao@uol.com')).toBe('joao@uol.com.br');
    for (const right of ['joao@gmail.com', 'joao@mail.com', 'joao@ymail.com', 'joao@yahoo.com', 'joao@empresa.com.br', 'joao', 'joao@', '@gmial.com', 'a@b@gmial.com']) {
      expect(suggestEmail(right), right).toBeNull();
    }
  });

  it('sends the code by itself on the sixth digit and goes back to where the person was', async () => {
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    expect(await screen.findByText('Falta só entrar para enviar o seu pedido.')).toBeInTheDocument();
    await user.click(await askForCode(user));
    await user.paste('123456');
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(fake.authCalls.map(call => call.method)).toEqual(['signInWithOtp', 'verifyOtp']);
    expect(sessionStorage.getItem('workeasy:entrar')).toBeNull();
    // The request says by itself what is left to do: no second message over its button
    expect(screen.queryByText('Pronto, você entrou.')).not.toBeInTheDocument();
    // Whoever had accepted everything is not asked again
    expect(recorded()).toEqual([]);
  });

  it.each(['123 456', '123-456'])('takes the code pasted as "%s", and sends it once', async pasted => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.click(await askForCode(user));
    await user.paste(pasted);
    expect(await screen.findByText('Página inicial')).toBeInTheDocument();
    expect(fake.authCalls.filter(call => call.method === 'verifyOtp')).toMatchObject([{ args: { token: '123456' } }]);
  });

  it('goes to the home page when there is no return address, and says it worked', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await askForCode(user), '123456');
    expect(await screen.findByText('Página inicial')).toBeInTheDocument();
    expect(await screen.findByText('Pronto, você entrou.')).toBeInTheDocument();
  });

  it('asks for the terms and the age after the code, only of whoever never accepted them', async () => {
    await consentsWith('none');
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    await user.type(await askForCode(user), '123456');
    expect(await screen.findByRole('heading', { level: 1, name: 'Você entrou. Falta só isto:' })).toBeInTheDocument();
    const accept = screen.getByRole('button', { name: 'Aceitar e continuar' });
    await user.click(accept);
    const terms = screen.getByRole('checkbox', { name: TERMS });
    const age = screen.getByRole('checkbox', { name: AGE });
    expect(terms).toHaveFocus();
    for (const box of [terms, age]) expect(box).toHaveAccessibleDescription('Marque esta caixa para continuar.');
    // One way to each text, over this screen (DD237)
    expect(screen.queryByRole('link', { name: /Termos de Uso|Política de Privacidade/ })).not.toBeInTheDocument();
    expect(recorded()).toEqual([]);

    // The words of the row tick the box: they are not links that lead away
    await user.click(screen.getByText(TERMS));
    expect(terms).toBeChecked();
    await user.click(accept);
    expect(age).toHaveFocus();
    await user.click(screen.getByText(AGE));
    await user.click(accept);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    // Three records, one for each act (DD20)
    expect(recorded()).toEqual(['terms', 'privacy', 'age_declaration']);
  });

  it('goes on from the title of the acceptance after the code, for whoever listens to the screen', async () => {
    await consentsWith('none');
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await askForCode(user), '123456');
    expect(await screen.findByRole('heading', { level: 1, name: 'Você entrou. Falta só isto:' })).toHaveFocus();
  });

  it('when what was accepted cannot be read, says so and tries again, without asking again for what is accepted', async () => {
    const answer = fake.tables.consents;
    fake.tables.consents = () => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    await user.type(await askForCode(user), '123456');
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(screen.getByRole('heading', { level: 1, name: 'Você entrou' })).toHaveFocus();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fake.tables.consents = answer;
    await user.click(retry);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(recorded()).toEqual([]);
  });

  it('keeps saying that it is working from the tap until the next screen opens', async () => {
    await consentsWith('none');
    const answer = fake.tables.consents;
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    await user.type(await askForCode(user), '123456');
    await user.click(await screen.findByRole('checkbox', { name: TERMS }));
    await user.click(screen.getByRole('checkbox', { name: AGE }));
    // The three records are made; reading them back takes long
    let arrive!: () => void;
    fake.tables.consents = (call =>
      call.op === 'insert' || recorded().length < 3 ? answer(call) : new Promise(resolve => { arrive = () => resolve(answer(call)); })) as typeof answer;
    await user.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    await waitFor(() => expect(recorded()).toHaveLength(3));
    expect(await screen.findByRole('button', { name: 'Registrando…' })).toBeDisabled();
    await act(async () => arrive());
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
  });

  it('says that the connection dropped right after the acceptance, and the same button goes on', async () => {
    await consentsWith('none');
    const answer = fake.tables.consents;
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    await user.type(await askForCode(user), '123456');
    await user.click(await screen.findByRole('checkbox', { name: TERMS }));
    await user.click(screen.getByRole('checkbox', { name: AGE }));
    // The three records are made, and reading them back fails
    fake.tables.consents = call =>
      call.op === 'insert' || recorded().length < 3 ? answer(call) : { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };
    const accept = screen.getByRole('button', { name: 'Aceitar e continuar' });
    await user.click(accept);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: TERMS })).toBeChecked();
    fake.tables.consents = answer;
    await user.click(accept);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(recorded()).toEqual(['terms', 'privacy', 'age_declaration']);
  });

  it('leaves the focus alone where the acceptance is a card of another page', async () => {
    await consentsWith('none');
    fake.session = { access_token: 't', user: { id: 'user-1', email: 'pessoa@exemplo.invalid' } };
    renderAt('/conta');
    expect(await screen.findByRole('checkbox', { name: TERMS })).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('says that the terms changed to whoever had accepted an older edition', async () => {
    await consentsWith('older');
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await askForCode(user), '123456');
    expect(await screen.findByRole('heading', { name: 'Os termos mudaram' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: AGE })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: TERMS }));
    await user.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    expect(await screen.findByText('Página inicial')).toBeInTheDocument();
    expect(recorded()).toEqual(['terms', 'privacy']);
  });

  it('empties the field after a wrong code, so the next one can be typed right away', async () => {
    fake.authHandlers = { verifyOtp: () => ({ data: { user: null, session: null }, error: { name: 'AuthApiError', code: 'otp_expired', status: 403, message: 'x' } }) };
    const user = userEvent.setup();
    renderAt('/entrar');
    const code = await askForCode(user);
    expect(screen.queryByRole('link', { name: /Não consigo entrar/ })).not.toBeInTheDocument();
    await user.type(code, '123465');
    await waitFor(() => expect(code).toHaveAccessibleDescription(/^Esse código não serviu\. Digite o código mais novo que você recebeu\./));
    expect(code).toHaveValue('');
    expect(code).toHaveFocus();
    // From the first failure on, a person is one tap away
    expect(screen.getByRole('link', { name: /Não consigo entrar/ })).toBeInTheDocument();

    fake.authHandlers = {};
    await user.type(code, '123456');
    expect(await screen.findByText('Página inicial')).toBeInTheDocument();
  });

  it('says how many numbers the code has when the button is tapped too early', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    const code = await askForCode(user);
    await user.type(code, '1234');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(code).toHaveAccessibleDescription(/^O código tem 6 números\. Confira se faltou algum\./);
    expect(code).toHaveValue('1234');
  });

  it('comes back to the code after a reload, and lets ask for another one only after a minute', async () => {
    const user = userEvent.setup();
    const first = renderAt('/entrar');
    await askForCode(user);
    first.unmount();
    // The browser keeps the state of the history entry through a reload
    renderAt('/entrar', { passo: 'codigo' });
    expect(await screen.findByLabelText(CODE)).toBeInTheDocument();
    expect(screen.getByText('pessoa@exemplo.invalid')).toBeInTheDocument();
    expect(screen.getByText(/Você pode pedir outro código em \d+ s\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pedir outro código' })).not.toBeInTheDocument();
  });

  it('sends another code when asked, and forgets the digits of the older one', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem('workeasy:entrar', JSON.stringify({ target: { kind: 'email', email: 'pessoa@exemplo.invalid' }, next: '/', sentAt: Date.now() - 61_000 }));
    renderAt('/entrar', { passo: 'codigo' });
    const code = await screen.findByLabelText(CODE);
    await user.type(code, '12');
    await user.click(screen.getByRole('button', { name: 'Pedir outro código' }));
    expect(await screen.findByText('Mandamos outro código. Use o mais novo.')).toBeInTheDocument();
    expect(code).toHaveValue('');
    expect(code).toHaveFocus();
    expect(sentCodes()).toEqual(['pessoa@exemplo.invalid']);
  });

  it('goes back to the address, filled in, with the phone\'s back button or "Corrigir"', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await askForCode(user, 'joao.silva@exemplo.invalid');
    await user.click(screen.getByRole('button', { name: 'Voltar do celular' }));
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('joao.silva@exemplo.invalid');

    // The same address within the minute: the code already sent still serves
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    await screen.findByLabelText(CODE);
    expect(sentCodes()).toEqual(['joao.silva@exemplo.invalid']);

    await user.click(screen.getByRole('button', { name: 'E-mail errado? Corrigir' }));
    const email = await screen.findByLabelText(EMAIL);
    expect(email).toHaveValue('joao.silva@exemplo.invalid');
    // What was tapped has left the screen: the field to correct takes the focus
    expect(email).toHaveFocus();
    await user.clear(email);
    await user.type(email, 'joao.s@exemplo.invalid');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    await screen.findByLabelText(CODE);
    expect(sentCodes()).toEqual(['joao.silva@exemplo.invalid', 'joao.s@exemplo.invalid']);
  });

  it('forgets the step once the code has expired', async () => {
    sessionStorage.setItem('workeasy:entrar', JSON.stringify({ target: { kind: 'email', email: 'pessoa@exemplo.invalid' }, next: '/pedido', sentAt: Date.now() - 61 * 60_000 }));
    renderAt('/entrar', { passo: 'codigo' });
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
  });

  it('opens the terms in a sheet on the same screen and gives the focus back', async () => {
    await consentsWith('none');
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await askForCode(user), '123456');
    const open = await screen.findByRole('button', { name: 'Ler os Termos de Uso' });
    await user.click(open);
    expect(await screen.findByRole('dialog', { name: 'Termos de Uso' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(open).toHaveFocus();
  });

  it('asks an account already signed in for what it lacks before going on', async () => {
    await consentsWith('none');
    renderAt('/entrar?next=%2Fpedido');
    await screen.findByLabelText(EMAIL);
    act(() => fake.signIn({ id: 'user-1', email: 'pessoa@exemplo.invalid' }));
    expect(await screen.findByRole('checkbox', { name: TERMS })).toBeInTheDocument();
    expect(screen.queryByText('Tela do pedido')).not.toBeInTheDocument();
  });

  it('still goes back to where the person was after a tap on "Entrar" of the menu, on either question', async () => {
    const user = userEvent.setup();
    renderAt('/entrar?next=%2Fpedido');
    await screen.findByLabelText(EMAIL);
    await user.click(screen.getByRole('link', { name: 'Entrar, no menu' }));
    expect(screen.getByText('Falta só entrar para enviar o seu pedido.')).toBeInTheDocument();
    await askForCode(user);
    await user.click(screen.getByRole('link', { name: 'Entrar, no menu' }));
    // The address is already there, and the code that was sent still serves
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('pessoa@exemplo.invalid');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    await user.type(await screen.findByLabelText(CODE), '123456');
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(sentCodes()).toHaveLength(1);
  });

  it('does not bring back who left while the code was being sent', async () => {
    const user = userEvent.setup();
    let answer: (value: { data: object; error: unknown }) => void = () => undefined;
    fake.authHandlers.signInWithOtp = (() => new Promise(resolve => { answer = resolve; })) as unknown as typeof fake.authHandlers.signInWithOtp;
    renderAt('/entrar');
    await user.type(await screen.findByLabelText(EMAIL), 'pessoa@exemplo.invalid');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    await user.click(screen.getByRole('link', { name: 'Pedir, no menu' }));
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    await act(async () => answer({ data: {}, error: null }));
    expect(screen.getByText('Tela do pedido')).toBeInTheDocument();
    expect(screen.queryByLabelText(CODE)).not.toBeInTheDocument();
  });

  describe('left for a screen that is still loading', () => {
    const person = { id: 'user-1', email: 'pessoa@exemplo.invalid' };
    /** The file of this screen never arrives: the address changes and the sign-in stays drawn. */
    const Slow = lazy(() => new Promise<never>(() => {}));
    let answer: (() => void) | undefined;
    const arrives = () => act(async () => {
      answer!();
      await new Promise(resolve => setTimeout(resolve, 100));
    });
    const show = () => {
      window.history.replaceState(null, '', '/entrar?next=%2Fmeus-servicos');
      render(
        <AuthProvider>
          <BrowserRouter>
            <Back />
            <Suspense fallback={null}>
              <Routes>
                <Route path="/entrar" element={<Entrar />} />
                <Route path="/pedido" element={<Slow />} />
                <Route path="*" element={<p>Outra tela</p>} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>,
      );
    };
    const typeCode = async (user: ReturnType<typeof userEvent.setup>) => {
      fake.authHandlers.verifyOtp = (() =>
        new Promise(resolve => {
          answer = () => {
            fake.signIn(person);
            resolve({ data: { user: person, session: fake.session }, error: null });
          };
        })) as unknown as typeof fake.authHandlers.verifyOtp;
      show();
      await user.type(await askForCode(user), '123456');
      await waitFor(() => expect(answer).toBeTypeOf('function'));
    };
    beforeEach(() => {
      answer = undefined;
    });

    it('while the code was being checked, is not brought back', async () => {
      const user = userEvent.setup();
      await typeCode(user);
      await user.click(screen.getByRole('link', { name: 'Pedir, no menu' }));
      await arrives();
      expect(window.location.pathname).toBe('/pedido');
      expect(screen.queryByText('Outra tela')).not.toBeInTheDocument();
    });

    it('from the e-mail, with the code still being checked, goes on as soon as they come back', async () => {
      const user = userEvent.setup();
      await typeCode(user);
      await user.click(screen.getByRole('button', { name: 'Voltar do celular' }));
      expect(await screen.findByLabelText(EMAIL)).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: 'Pedir, no menu' }));
      await arrives();
      await user.click(screen.getByRole('button', { name: 'Voltar do celular' }));
      expect(await screen.findByText('Outra tela')).toBeInTheDocument();
      expect(window.location.pathname).toBe('/meus-servicos');
    });

    it('already signed in, while the terms were being checked, goes on as soon as they come back', async () => {
      await consentsWith('current');
      const { consents } = fake.tables;
      fake.tables.consents = (call => new Promise(resolve => { answer = () => resolve(consents(call)); }) as never);
      fake.session = { access_token: 't', user: person };
      const user = userEvent.setup();
      show();
      await waitFor(() => expect(answer).toBeTypeOf('function'));
      await user.click(screen.getByRole('link', { name: 'Pedir, no menu' }));
      await arrives();
      expect(window.location.pathname).toBe('/pedido');
      await user.click(screen.getByRole('button', { name: 'Voltar do celular' }));
      expect(await screen.findByText('Outra tela')).toBeInTheDocument();
    });
  });

  it('goes straight to deleting the account, without asking to accept the terms first', async () => {
    await consentsWith('none');
    fake.session = { access_token: 't', user: { id: 'user-1', email: 'pessoa@exemplo.invalid' } };
    renderAt('/entrar?next=%2Fconta%23excluir');
    expect(await screen.findByRole('heading', { name: 'Excluir minha conta' })).toBeInTheDocument();
    // Still asked there, in a card
    expect(await screen.findByRole('checkbox', { name: TERMS })).toBeInTheDocument();
  });

  it('keeps the old form where the old screens are on', async () => {
    setDeviceChoice('antiga');
    renderAt('/entrar');
    expect(await screen.findByLabelText('Seu e-mail')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Termos de Uso' })).toHaveAttribute('href', '/termos');
    expect(screen.getByRole('link', { name: 'Política de Privacidade' })).toHaveAttribute('href', '/privacidade');
  });
});
