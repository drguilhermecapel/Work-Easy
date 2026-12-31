import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  NEIGHBORHOODS, acceptedConsents, baseTables, ok, policyRow, profileRow, providerRow, ruleError, signInProvider, USER_ID, verificationPlanOf,
  type ProFake, type Result, type TableCall,
} from './fake';
import { expectAccessibleScreen } from '../a11y/contract';
import { bairro } from '../../copy/comum/bairro';
import { kit } from '../../copy/comum/kit';
import { aceite } from '../../copy/conta/aceite';
import { entrarSimples } from '../../copy/conta/entrarSimples';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { documentos } from '../../copy/trabalho/documentos';
import { storedSignupSource } from '../../lib/signupSource';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import { EMPTY_WORKER, checkWorker, isOpenFor, namedOccupation, workPhrase, type WorkerDraft } from '../../pages/pro/cadastroRapidoModel';

// The registration of who wants to work, one question per screen (plan QT-02).
const state = vi.hoisted(() => ({ featured: [] as string[], search: null as Promise<void> | null }));

vi.mock('../../catalog/lexicalLoader', async importOriginal => {
  const original = await importOriginal<typeof import('../../catalog/lexicalLoader')>();
  return {
    loadedLexicalEngine: () => (state.search ? undefined : original.loadedLexicalEngine()),
    loadLexicalEngine: () => (state.search ?? Promise.resolve()).then(original.loadLexicalEngine),
  };
});

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({
        ...original.DEFAULT_SETTINGS,
        featuredOccupations: state.featured,
      }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const { findOccupation } = await import('../../catalog');
const fake = supabase as unknown as ProFake;

const DRAFT = 'workeasy:rascunho:cadastro-trabalho';
const NUTRITION = policyRow('nutricionista', { regulated: true, registry_name: 'CRN', verification: ['documento_selfie', 'registro_profissional'] });
const DISTRICTS = [
  ...NEIGHBORHOODS,
  { id: 'nb-saude', city: 'São Paulo', name: 'Saúde', slug: 'saude', zone: 'Sul' },
  { id: 'nb-moema', city: 'São Paulo', name: 'Moema', slug: 'moema', zone: 'Sul' },
];
const BROKEN = (): Result => ({ data: null, error: { code: 'XX000', message: 'boom' } });
const NO_NETWORK = (): Result => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
const NEVER = () => new Promise<Result>(() => undefined) as unknown as Result;

let provider: ReturnType<typeof providerRow> | null;
let waiting: Record<string, unknown> | null;
let profile: Record<string, unknown>;

const calls = (name: string) => fake.rpcCalls.filter(c => c.name === name).map(c => c.args);
const firstDocument = () => screen.findByRole('heading', { name: documentos.partes.documento.titulo });

/** Where the person is, and the phone's own Back. */
const Phone = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="where">{`${pathname}${search}`}</p>
      <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button>
    </>
  );
};

/** The registration opened from another page, with the state its history entry has. */
const visit = (address = '/pro/cadastro', entry: object | null = null) => {
  const [pathname, search = ''] = address.split('?');
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/antes', { pathname, search: search && `?${search}`, state: entry }]} initialIndex={1}>
        <Phone />
        <Suspense fallback={<p>Carregando…</p>}>
          <Routes>
            {proRoutes}
            <Route path="/entrar" element={<Entrar />} />
            <Route path="*" element={null} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </AuthProvider>,
  );
};
const keep = (answers: Partial<WorkerDraft>, question = 'celular') => {
  localStorage.setItem(DRAFT, JSON.stringify({ savedAt: Date.now(), value: { ...EMPTY_WORKER, ...answers } }));
  localStorage.setItem(`${DRAFT}:passo`, JSON.stringify({ savedAt: Date.now(), value: question }));
};
const ANSWERS = { name: 'Joana Lima', phone: '11 91234-5678', occupationSlug: 'diarista', neighborhoodId: 'nb-lapa' };

const question = (name: string) => screen.findByRole('heading', { level: 2, name });
const waitingList = () => screen.findByRole('heading', { name: t.naListaTitulo });
/** The focus follows the title right after it is drawn. */
const focused = async (title: Promise<HTMLElement>) => {
  const heading = await title;
  await waitFor(() => expect(heading).toHaveFocus());
};
const tap = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const sayWork = async (words = 'faço faxina', option = 'Diarista') => {
  await userEvent.type(await screen.findByLabelText(t.oQue), words);
  await userEvent.click(await screen.findByRole('button', { name: option }));
};
/** The optional question of who does only one thing: nothing to choose, "Continuar". */
const noOthers = async () => {
  await question(t.outros);
  await tap(kit.next);
};
const sayDistrict = async (name = 'Lapa') => {
  await userEvent.type(await screen.findByLabelText(t.onde), name);
  await userEvent.click(await screen.findByRole('button', { name }));
};
const sayName = async (name = 'Joana Lima') => {
  await userEvent.type(await screen.findByLabelText(t.nome), name);
  await tap(kit.next);
};
const sayPhone = async () => userEvent.type(await screen.findByLabelText(t.celular), '11 91234-5678');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.featured = [];
  state.search = null;
  forgetRideNetwork();
  provider = null;
  waiting = null;
  profile = profileRow(USER_ID, { role: 'client', full_name: null, phone: null });
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    profiles: (call: TableCall) => {
      if (call.op === 'update') profile = { ...profile, ...(call.payload as object) };
      return ok(profile);
    },
    providers: () => ok(provider),
    neighborhoods: () => ok(DISTRICTS),
    occupation_policies: (call: TableCall) => {
      const wanted = (call.filters.find(([op]) => op === 'in')?.[2] ?? []) as string[];
      return ok([NUTRITION, policyRow('diarista')].filter(row => wanted.includes(row.occupation_slug as string)));
    },
    provider_occupations: () => ok([]),
    provider_neighborhoods: () => ok([]),
    provider_documents: () => ok([]),
  };
  fake.rpcs.ride_network_open = () => ok(false);
  fake.rpcs.my_worker_waitlist = () => ok(waiting);
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], [], true));
  fake.rpcs.start_provider = args => {
    provider = providerRow({ status: 'draft', display_name: args?.p_display_name, slug: 'joana-lima' });
    return ok({ provider_id: USER_ID, slug: 'joana-lima', created: true });
  };
  fake.rpcs.join_worker_waitlist = args => {
    waiting = { occupation_slug: args?.p_occupation, neighborhood_id: args?.p_neighborhood, coverage: args?.p_coverage };
    return ok(null);
  };
  fake.rpcs.leave_worker_waitlist = () => {
    waiting = null;
    return ok(true);
  };
});

describe('registration, one question per screen (plan QT-02)', () => {
  it('five questions, one of them optional, create the registration, without asking for a page address', async () => {
    visit();
    expect(await question(t.oQue)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: t.titulo })).toBeInTheDocument();
    expect(screen.getByText(t.abertura(5))).toBeInTheDocument();
    expect(screen.getByText(kit.progress(1, 5))).toBeInTheDocument();
    // One thing to fill at a time
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await sayWork();

    await focused(question(t.outros));
    expect(screen.getByText(kit.progress(2, 5))).toBeInTheDocument();
    expectAccessibleScreen();
    await tap(kit.next);

    await focused(question(t.onde));
    expect(screen.getByText(kit.progress(3, 5))).toBeInTheDocument();
    expect(screen.queryByText(t.abertura(5))).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await sayDistrict();

    await focused(question(t.nome));
    expect(screen.getByLabelText(t.nome)).toHaveAccessibleDescription(t.nomeAjuda);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await sayName();

    await focused(question(t.celular));
    expect(screen.getByLabelText(t.celular)).toHaveAccessibleDescription(t.celularAjuda);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    // Signed in: there is no sign-in left to announce
    expect(screen.queryByText(t.entrarAviso)).not.toBeInTheDocument();
    await sayPhone();
    expect(calls('start_provider')).toEqual([]);
    await tap(t.criar);

    await waitFor(() =>
      expect(calls('start_provider')).toEqual([
        { p_display_name: 'Joana Lima', p_occupation: 'diarista', p_neighborhood: 'nb-lapa', p_coverage: 'bairro', p_registry_number: null, p_registry_uf: null },
      ]),
    );
    expect(profile).toMatchObject({ phone: '+5511912345678', full_name: 'Joana Lima' });
    // The next steps take the screen's place, and the address is not called "endereço"
    await focused(firstDocument());
    expect(screen.getByText(documentos.criado)).toBeInTheDocument();
    expect(screen.queryByText(/Endereço da sua página/)).not.toBeInTheDocument();
    expect(localStorage.getItem(DRAFT)).toBeNull();
    expect(localStorage.getItem(`${DRAFT}:passo`)).toBeNull();
  });

  it('an occupation with a registry has one more question, right after the first', async () => {
    visit();
    await sayWork('nutricionista', 'Nutricionista');
    await focused(question(t.registro));
    expect(screen.getByText(kit.progress(2, 6))).toBeInTheDocument();
    expect(screen.getByText(t.registroTexto('CRN'))).toBeInTheDocument();
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.registroNumeroErro);
    expect(screen.getByLabelText(t.registroNumero)).toHaveFocus();
    expect(screen.getByLabelText(t.registroNumero)).toHaveAccessibleDescription(new RegExp(t.registroNumeroErro));
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText(t.registroNumero), '123456');
    // The state is said by the person, never assumed
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.registroEstadoErro);
    expect(screen.getByRole('group', { name: t.registroEstado })).toHaveAccessibleDescription(t.registroEstadoErro);
    expect(screen.getByRole('button', { name: new RegExp(t.registroEstado) })).toHaveFocus();
    await tap(new RegExp(t.registroEstado));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'São Paulo' }));
    await tap(kit.next);
    await noOthers();
    await sayDistrict();
    await sayName();
    await sayPhone();
    await tap(t.criar);
    await waitFor(() => expect(calls('start_provider')[0]).toMatchObject({ p_occupation: 'nutricionista', p_registry_number: '123456', p_registry_uf: 'SP' }));
  });

  it('"Continuar" always answers: it says what is missing in each question and puts the focus there', async () => {
    visit();
    await question(t.oQue);
    expectAccessibleScreen();
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.oQueFalta);
    expect(screen.getByLabelText(t.oQue)).toHaveFocus();
    expect(screen.getByLabelText(t.oQue)).toHaveAccessibleDescription(t.oQueFalta);
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText(t.oQue), 'faço faxina');
    await screen.findByRole('button', { name: 'Diarista' });
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.oQueToque);
    // The options, not the field: the phone's keyboard would cover them
    expect(screen.getByRole('list', { name: t.oQueOpcoes })).toHaveAccessibleDescription(t.oQueToque);
    expect(screen.getByRole('button', { name: 'Diarista' })).toHaveFocus();
    await tap('Diarista');
    await noOthers();

    await question(t.onde);
    expect(screen.getByText(t.ondeAjuda)).toBeInTheDocument();
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.ondeErro);
    expect(screen.getByLabelText(t.onde)).toHaveFocus();
    expect(screen.getByLabelText(t.onde)).toHaveAccessibleDescription(t.ondeErro);
    expectAccessibleScreen();
    await sayDistrict();

    await question(t.nome);
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.nomeErro);
    expect(screen.getByLabelText(t.nome)).toHaveFocus();
    expect(screen.getByLabelText(t.nome)).toHaveAccessibleDescription(new RegExp(t.nomeErro));
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText(t.nome), 'Joana Lima');
    expect(screen.queryByText(t.nomeErro)).not.toBeInTheDocument();
    await tap(kit.next);

    await userEvent.type(await screen.findByLabelText(t.celular), '123');
    await tap(t.criar);
    expect(screen.getByRole('alert')).toHaveTextContent(t.celularErro);
    expect(screen.getByLabelText(t.celular)).toHaveFocus();
    expect(screen.getByLabelText(t.celular)).toHaveAccessibleDescription(/como \(11\) 91234-5678/);
    expectAccessibleScreen();
    expect(calls('start_provider')).toEqual([]);
  });

  it('a name typed whole, accents aside, is chosen and shown, and the screen does not turn by itself', async () => {
    visit();
    const field = await screen.findByLabelText(t.oQue);
    await userEvent.type(field, 'BABA');
    expect(await screen.findByText(t.entendi('Babá'))).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: 'Babá' })).toHaveAttribute('aria-pressed', 'true');
    expect(await question(t.oQue)).toBeInTheDocument();
    // Going on typing takes it back
    await userEvent.type(field, 'x');
    expect(screen.queryByText(t.entendi('Babá'))).not.toBeInTheDocument();
    await userEvent.type(field, '{Backspace}');
    await screen.findByText(t.entendi('Babá'));
    await tap(kit.next);
    expect(await question(t.outros)).toBeInTheDocument();
  });

  it('the only guess there is gets chosen too', async () => {
    visit();
    await userEvent.type(await screen.findByLabelText(t.oQue), 'marido de aluguel');
    const options = await screen.findByRole('list', { name: t.oQueOpcoes });
    await waitFor(() => expect(within(options).getAllByRole('button')).toHaveLength(1));
    expect(await within(options).findByRole('button', { pressed: true })).toBeInTheDocument();
    expect(await question(t.oQue)).toBeInTheDocument();
  });

  it('only a tap goes on by itself: the options are buttons, and the arrow keys choose nothing', async () => {
    visit();
    await userEvent.type(await screen.findByLabelText(t.oQue), 'faxina');
    const option = await screen.findByRole('button', { name: 'Diarista' });
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    option.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{ArrowRight}');
    expect(option).toHaveAttribute('aria-pressed', 'false');
    expect(await question(t.oQue)).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await focused(question(t.outros));
  });

  it('when the search does not arrive, does not say that the work does not exist: it points at the list', async () => {
    state.search = Promise.reject(new Error('offline'));
    // Until the person types nobody listens to the refusal
    state.search.catch(() => undefined);
    visit();
    await userEvent.type(await screen.findByLabelText(t.oQue), 'lavo e passo pra fora');
    expect(await screen.findByText(t.semBusca)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(t.semResultado)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.lista })).toBeInTheDocument();
  });

  it('words nobody offers lead to the complete list, in the same place, and a choice there goes on', async () => {
    visit();
    await userEvent.type(await screen.findByLabelText(t.oQue), 'xyzzy');
    expect(await screen.findByText(t.semResultado)).toHaveAttribute('role', 'status');
    // With nothing to tap on, "Continuar" sends to the list and not to options that are not there
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.oQueToque);
    expect(t.oQueToque).toMatch(/lista completa/);
    expect(screen.getByRole('button', { name: t.lista })).toHaveFocus();
    await tap(t.lista);
    expect(screen.getByRole('button', { name: t.fecharLista })).toHaveFocus();
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText(t.listaRotulo), 'passadeira');
    await userEvent.click(await screen.findByRole('button', { name: /Passadeira/ }));
    await focused(question(t.outros));
    await tap(kit.back);
    expect(await screen.findByRole('button', { name: 'Passadeira' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('no district is offered before typing, and the popular name of a bairro is understood', async () => {
    visit('/pro/cadastro?ocupacao=diarista');
    await noOthers();
    await question(t.onde);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(t.onde), 'Osasco');
    expect(await screen.findByText(bairro.naoAchamos)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: bairro.lista })).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(t.onde));
    await userEvent.type(screen.getByLabelText(t.onde), 'vila mad');
    await userEvent.click(await screen.findByRole('button', { name: 'Vila Madalena (Pinheiros)' }));
    await question(t.nome);
    // Shown back by the name the person used
    await tap(kit.back);
    expect(await screen.findByLabelText(t.onde)).toHaveValue('Vila Madalena (Pinheiros)');
    expect(JSON.parse(localStorage.getItem(DRAFT)!).value).toMatchObject({ neighborhoodId: 'nb-pinheiros' });
  });

  it('what else the person does goes with the registration, never the main service twice, and survives going back (DD252)', async () => {
    visit();
    await sayWork();
    await question(t.outros);
    // The main one is not offered again, nor one that needs a registry number, which this question cannot ask
    expect(screen.queryByRole('button', { name: 'Diarista' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Passadeira' }));
    await tap('Pintor');
    expect(screen.queryByRole('button', { name: /Secret/ })).not.toBeInTheDocument();
    // Any other of the catalog, found by its name; the one with a registry says where to add it
    await tap(t.outrosProcurar);
    await userEvent.type(screen.getByLabelText(t.listaRotulo), 'nutricionista');
    await userEvent.click((await screen.findAllByRole('button', { name: /^Nutricionista/ }))[0]);
    expect(await screen.findByText(t.outrosPedeRegistro('Nutricionista'))).toHaveAttribute('role', 'status');
    // Another main service: the one chosen among the others leaves them
    await tap(kit.back);
    await userEvent.clear(await screen.findByLabelText(t.oQue));
    await sayWork('passadeira', 'Passadeira');
    await question(t.outros);
    expect(screen.queryByRole('button', { name: 'Passadeira' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pintor' })).toHaveAttribute('aria-pressed', 'true');
    await tap(kit.next);
    await sayDistrict();
    await sayName();
    await sayPhone();
    await tap(t.criar);
    await waitFor(() => expect(calls('start_provider')).toEqual([expect.objectContaining({ p_occupation: 'passadeira', p_others: ['pintor'] })]));
  });

  it('says which of the others do not take requests yet, and the waiting list does not ask for others', async () => {
    state.featured = ['diarista'];
    visit();
    await sayWork();
    await userEvent.click(await screen.findByRole('button', { name: 'Pintor' }));
    expect(screen.getByText(t.outrosFechados('Pintor'))).toBeInTheDocument();
    await tap(kit.back);
    await userEvent.clear(await screen.findByLabelText(t.oQue));
    await sayWork('passadeira', 'Passadeira');
    await focused(question(t.onde));
  });

  it('"Voltar" and the phone return one question at a time, with the answers, and the first one leaves', async () => {
    visit();
    await sayWork();
    await noOthers();
    await sayDistrict();
    await sayName();
    await sayPhone();
    await tap('Voltar do celular');
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Joana Lima');
    await tap(kit.back);
    expect(await screen.findByLabelText(t.onde)).toHaveValue('Lapa');
    await tap(kit.back);
    await question(t.outros);
    await tap(kit.back);
    expect(await screen.findByLabelText(t.oQue)).toHaveValue('faço faxina');
    expect(screen.getByRole('button', { name: 'Diarista' })).toHaveAttribute('aria-pressed', 'true');
    await tap(kit.back);
    expect(screen.getByTestId('where')).toHaveTextContent('/para-profissionais');
    expect(calls('start_provider')).toEqual([]);
  });

  it('"Voltar" on the first question returns to the page of this site the person came from', async () => {
    // What the browser keeps for an entry that is not the first of this visit
    window.history.replaceState({ idx: 1 }, '');
    try {
      visit();
      await question(t.oQue);
      await tap(kit.back);
      expect(screen.getByTestId('where')).toHaveTextContent('/antes');
    } finally {
      window.history.replaceState(null, '');
    }
  });

  it('keeps the channel of the QR card when "Criar meu cadastro" was tapped before the app loaded', async () => {
    const referrer = vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${window.location.origin}/para-profissionais/?origem=portaria`);
    visit();
    await question(t.oQue);
    expect(storedSignupSource()).toBe('portaria');
    referrer.mockRestore();
  });

  it('a reload opens the question the person was on, with what was typed', async () => {
    const first = visit();
    await sayWork();
    await noOthers();
    // Letters of a district not chosen yet count too
    await userEvent.type(await screen.findByLabelText(t.onde), 'lap');
    first.unmount();
    const second = visit();
    expect(await screen.findByLabelText(t.onde)).toHaveValue('lap');
    await userEvent.click(await screen.findByRole('button', { name: 'Lapa' }));
    await userEvent.type(await screen.findByLabelText(t.nome), 'Joana');
    second.unmount();
    visit();
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Joana');
    // The answer that completes the question never turns the screen: only the button does
    await userEvent.type(screen.getByLabelText(t.nome), ' Lima');
    expect(await question(t.nome)).toBeInTheDocument();
  });

  it('an entry of the history ahead of the answers shows the first one missing, and typing it does not turn the screen', async () => {
    keep({ ...ANSWERS, name: '' });
    visit('/pro/cadastro', { passo: 'celular' });
    await userEvent.type(await screen.findByLabelText(t.nome), 'Joana Lima');
    expect(await question(t.nome)).toBeInTheDocument();
    await tap(kit.next);
    expect(await question(t.celular)).toBeInTheDocument();
  });

  it('a link with an occupation starts at the second question, over an older draft, and keeps a later choice', async () => {
    keep({ name: 'Joana Lima', occupationSlug: 'diarista' }, 'oque');
    const link = visit('/pro/cadastro?ocupacao=passadeira');
    expect(await question(t.outros)).toBeInTheDocument();
    await tap(kit.back);
    expect(await screen.findByRole('button', { name: 'Passadeira' })).toHaveAttribute('aria-pressed', 'true');
    await tap('Diarista');
    await noOthers();
    await sayDistrict();
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Joana Lima');
    link.unmount();
    visit('/pro/cadastro?ocupacao=passadeira', { passo: 'oque' });
    expect(await screen.findByRole('button', { name: 'Diarista' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a link to an occupation with a registry starts at the registry', async () => {
    visit('/pro/cadastro?ocupacao=nutricionista');
    expect(await question(t.registro)).toBeInTheDocument();
  });

  it('the name and the phone of the account come filled in', async () => {
    profile = profileRow(USER_ID, { role: 'client', full_name: 'Ana Souza', phone: '+5511912345678' });
    visit('/pro/cadastro?ocupacao=diarista');
    await noOthers();
    await sayDistrict();
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Ana Souza');
    await tap(kit.next);
    expect(await screen.findByLabelText(t.celular)).toHaveValue('(11) 91234-5678');
    await tap(t.criar);
    await waitFor(() => expect(calls('start_provider')[0]).toMatchObject({ p_display_name: 'Ana Souza' }));
  });

  it('who already had a draft registration is not told it was just created', async () => {
    provider = providerRow({ status: 'draft' });
    visit();
    expect(await firstDocument()).toBeInTheDocument();
    expect(screen.queryByText(documentos.criado)).not.toBeInTheDocument();
  });

  it('districts that do not load can be tried again, without blaming the person or losing what was typed', async () => {
    let answer: (result: Result) => void = () => undefined;
    const works = fake.tables.neighborhoods;
    fake.tables.neighborhoods = () => new Promise<Result>(resolve => { answer = resolve; }) as unknown as Result;
    visit('/pro/cadastro?ocupacao=diarista');
    await noOthers();
    const field = await screen.findByLabelText(t.onde);
    await userEvent.type(field, 'lap');
    expect(screen.getByText(bairro.carregando)).toHaveAttribute('role', 'status');
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.aindaCarregando);

    await act(async () => answer(NO_NETWORK()));
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(field).not.toBeVisible();
    expect(screen.getByText(bairro.carregando)).not.toBeVisible();
    await tap(kit.next);
    expect(screen.getByText(t.tenteDeNovo)).toHaveAttribute('role', 'alert');
    expect(retry).toHaveFocus();
    expect(screen.queryByText(t.ondeErro)).not.toBeInTheDocument();

    fake.tables.neighborhoods = works;
    await userEvent.click(retry);
    await focused(question(t.onde));
    await waitFor(() => expect(field).toBeVisible());
    expect(field).toHaveValue('lap');
    await userEvent.click(await screen.findByRole('button', { name: 'Lapa' }));
    expect(await question(t.nome)).toBeInTheDocument();
  });

  it('answers given before keep the last question open while the districts do not load', async () => {
    const works = fake.tables.neighborhoods;
    fake.tables.neighborhoods = NO_NETWORK;
    keep(ANSWERS);
    visit();
    expect(await screen.findByLabelText(t.celular)).toHaveValue('11 91234-5678');
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    await tap(t.criar);
    expect(screen.getByText(t.tenteDeNovo)).toHaveAttribute('role', 'alert');
    expect(calls('start_provider')).toEqual([]);
    fake.tables.neighborhoods = works;
    await userEvent.click(retry);
    await waitFor(() => expect(screen.queryByText(t.tenteDeNovo)).not.toBeInTheDocument());
    await tap(t.criar);
    expect(await firstDocument()).toBeInTheDocument();
  });

  it('a tap answers at once while the registry rule is on its way, and goes on without it when it takes too long', async () => {
    fake.tables.occupation_policies = NEVER;
    visit();
    await userEvent.type(await screen.findByLabelText(t.oQue), 'faxina');
    const option = await screen.findByRole('button', { name: 'Diarista' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(option);
      expect(await screen.findByText('Carregando…')).toHaveAttribute('role', 'status');
      expect(screen.queryByLabelText(t.oQue)).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(4000));
      await focused(question(t.outros));
    } finally {
      vi.useRealTimers();
    }
  });

  it('a registry rule that arrives after the wait does not turn the page of who is already typing', async () => {
    let arrive!: () => void;
    fake.tables.occupation_policies = () => new Promise<Result>(resolve => { arrive = () => resolve(ok([NUTRITION])); }) as never;
    visit();
    await userEvent.type(await screen.findByLabelText(t.oQue), 'nutricionista');
    const option = await screen.findByRole('button', { name: 'Nutricionista' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(option);
      await act(() => vi.advanceTimersByTimeAsync(4000));
      await question(t.outros);
      await user.click(screen.getByRole('button', { name: kit.next }));
      await user.type(await screen.findByLabelText(t.onde), 'La');
      await act(async () => arrive());
      await user.keyboard('pa');
      expect(screen.getByLabelText(t.onde)).toHaveValue('Lapa');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a visitor answers before signing in', () => {
  it('goes from the last answer to the code, accepts the terms, and finds the first document: nothing is asked twice', async () => {
    fake.session = null;
    const order: string[] = [];
    let consents: unknown[] = [];
    fake.tables.consents = (call: TableCall) => {
      if (call.op !== 'insert') return ok(consents);
      const { purpose } = call.payload as { purpose: string };
      order.push(purpose);
      consents = acceptedConsents().filter(row => order.includes(row.purpose));
      return ok(null);
    };
    const create = fake.rpcs.start_provider;
    fake.rpcs.start_provider = args => {
      order.push('start_provider');
      return create(args);
    };
    fake.authHandlers.verifyOtp = () => {
      const user = { id: USER_ID, email: 'joana@exemplo.invalid' };
      fake.signIn(user);
      return { data: { user, session: fake.session }, error: null };
    };

    visit();
    await sayWork();
    await noOthers();
    await sayDistrict();
    await sayName();
    await sayPhone();
    expect(screen.getByText(t.entrarAviso)).toBeInTheDocument();
    await tap(kit.next);
    expect(screen.getByTestId('where')).toHaveTextContent(`/entrar?next=${encodeURIComponent('/pro/cadastro')}`);
    expect(calls('start_provider')).toEqual([]);

    await userEvent.type(await screen.findByLabelText(entrarSimples.ask.email), 'joana@exemplo.invalid');
    await tap(entrarSimples.send);
    await userEvent.type(await screen.findByLabelText(entrarSimples.codeTitle), '123456');
    await userEvent.click(await screen.findByRole('checkbox', { name: aceite.terms }));
    await userEvent.click(screen.getByRole('checkbox', { name: aceite.age }));
    expect(calls('start_provider')).toEqual([]);
    await tap(aceite.accept);

    expect(await firstDocument()).toBeInTheDocument();
    expect(screen.getByText(documentos.criado)).toBeInTheDocument();
    expect(order).toEqual(['terms', 'privacy', 'age_declaration', 'start_provider']);
    expect(calls('start_provider')).toEqual([expect.objectContaining({ p_display_name: 'Joana Lima', p_occupation: 'diarista', p_neighborhood: 'nb-lapa' })]);
    expect(profile).toMatchObject({ phone: '+5511912345678', full_name: 'Joana Lima' });
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it('back from the sign-in, says that the registration is being created', async () => {
    fake.rpcs.start_provider = NEVER;
    keep({ ...ANSWERS, signingIn: true });
    visit('/pro/cadastro', { entrou: true });
    expect(await screen.findByText(t.criando)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expectAccessibleScreen();
    // The mark goes away before anything is sent, so a reload does not send again
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT)!).value).toMatchObject({ signingIn: false, name: 'Joana Lima' }));
    expect(calls('start_provider')).toHaveLength(1);
  });

  it.each([
    ['a plain visit with the answers kept', { ...ANSWERS }, { entrou: true }],
    ['a visit that did not come from the sign-in', { ...ANSWERS, signingIn: true }, null],
  ])('nothing is sent by itself in %s', async (_, answers, entry) => {
    keep(answers);
    visit('/pro/cadastro', entry);
    expect(await question(t.celular)).toBeInTheDocument();
    expect(screen.getByLabelText(t.celular)).toHaveValue('11 91234-5678');
    expect(calls('start_provider')).toEqual([]);
    await tap(t.criar);
    expect(await firstDocument()).toBeInTheDocument();
    expect(calls('start_provider')).toHaveLength(1);
  });

  it.each([
    ['the network fails', NO_NETWORK, /Sem conexão/],
    ['the database refuses', () => ruleError('invalid_input'), /Confira os dados/],
  ])('when %s, the last question opens with the answers, the reason and the button', async (_, answer, reason) => {
    const works = fake.rpcs.start_provider;
    fake.rpcs.start_provider = answer;
    keep({ ...ANSWERS, signingIn: true });
    const first = visit('/pro/cadastro', { entrou: true });
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(await question(t.celular)).toBeInTheDocument();
    expect(screen.getByLabelText(t.celular)).toHaveValue('11 91234-5678');
    first.unmount();

    // A reload keeps the answers and does not send again by itself
    visit('/pro/cadastro', { entrou: true });
    await question(t.celular);
    expect(calls('start_provider')).toHaveLength(1);
    // Refused again at the person's own tap: the same screen, the answer and the button are still there
    await tap(t.criar);
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByLabelText(t.celular)).toHaveValue('11 91234-5678');
    fake.rpcs.start_provider = works;
    await tap(t.criar);
    expect(await firstDocument()).toBeInTheDocument();
    expect(calls('start_provider')).toHaveLength(3);
  });

  it('a registry that only the database knew about opens its question', async () => {
    const works = fake.rpcs.start_provider;
    fake.rpcs.start_provider = () => ruleError('registry_required');
    keep({ ...ANSWERS, signingIn: true });
    visit('/pro/cadastro', { entrou: true });
    await focused(question(t.registro));
    expect(calls('start_provider')).toHaveLength(1);
    fake.rpcs.start_provider = works;
    await userEvent.type(screen.getByLabelText(t.registroNumero), '123456');
    await tap(new RegExp(t.registroEstado));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'São Paulo' }));
    // Completing the answer does not turn the screen
    expect(await question(t.registro)).toBeInTheDocument();
    for (const next of [t.outros, t.onde, t.nome, t.celular]) {
      await tap(kit.next);
      await question(next);
    }
    await tap(t.criar);
    expect(await firstDocument()).toBeInTheDocument();
    expect(calls('start_provider')).toHaveLength(2);
    expect(calls('start_provider')[1]).toMatchObject({ p_registry_number: '123456', p_registry_uf: 'SP' });
  });

  it('a registration the account does not show yet has a way out', async () => {
    fake.rpcs.start_provider = () => ok({ provider_id: USER_ID, slug: 'joana-lima', created: true });
    keep(ANSWERS);
    visit();
    await question(t.celular);
    await waitFor(() => expect(screen.getByRole('button', { name: t.criar })).toBeEnabled());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(screen.getByRole('button', { name: t.criar }));
      await screen.findByText(t.criando);
      await act(() => vi.advanceTimersByTimeAsync(6000));
      expect(await screen.findByText(t.criado)).toHaveAttribute('role', 'status');
      provider = providerRow({ status: 'draft' });
      await user.click(screen.getByRole('button', { name: kit.next }));
      expect(await firstDocument()).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('who has just created the registration still reads that it exists when the internet drops', async () => {
    let down = false;
    fake.tables.providers = () => (down ? NO_NETWORK() : ok(provider));
    fake.rpcs.start_provider = () => {
      provider = providerRow({ status: 'draft' });
      down = true;
      return ok({ provider_id: USER_ID, slug: 'joana-lima', created: true });
    };
    keep(ANSWERS);
    visit();
    await question(t.celular);
    await waitFor(() => expect(screen.getByRole('button', { name: t.criar })).toBeEnabled());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(screen.getByRole('button', { name: t.criar }));
      await screen.findByText(t.criando);
      await act(() => vi.advanceTimersByTimeAsync(6000));
      expect(await screen.findByText(t.criado)).toHaveAttribute('role', 'status');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      down = false;
      await user.click(screen.getByRole('button', { name: kit.next }));
      expect(await firstDocument()).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a work that has not opened (plan, decision 2)', () => {
  beforeEach(() => {
    state.featured = ['encanador'];
  });

  it('says there are no requests yet and keeps a place in the list, without a document', async () => {
    visit('/pro/cadastro?ocupacao=diarista');
    await sayDistrict();
    // The tap stays here, for the person to read what that means
    expect(await screen.findByText(t.esperaTitulo)).toBeInTheDocument();
    expect(screen.queryByText(t.ondeAjuda)).not.toBeInTheDocument();
    await focused(question(t.onde));
    expectAccessibleScreen();
    await tap(kit.next);
    await sayName();
    await sayPhone();
    expect(screen.getByText(t.esperaTitulo)).toBeInTheDocument();
    await tap(t.entrarNaLista);
    await focused(waitingList());
    expectAccessibleScreen();
    expect(calls('join_worker_waitlist')).toEqual([{ p_occupation: 'diarista', p_neighborhood: 'nb-lapa', p_coverage: 'bairro' }]);
    expect(calls('start_provider')).toEqual([]);
    expect(profile).toMatchObject({ phone: '+5511912345678', full_name: 'Joana Lima' });

    await tap(t.sair);
    expect(await screen.findByLabelText(t.oQue)).toHaveValue('');
    await focused(question(t.oQue));
    expect(calls('leave_worker_waitlist')).toHaveLength(1);
  });

  it('back from the sign-in, the waiting list still needs its own tap', async () => {
    keep({ ...ANSWERS, signingIn: true });
    visit('/pro/cadastro', { entrou: true });
    expect(await screen.findByRole('button', { name: t.entrarNaLista })).toBeInTheDocument();
    expect(screen.getByText(t.esperaTitulo)).toBeInTheDocument();
    expect(calls('join_worker_waitlist')).toEqual([]);
    await tap(t.entrarNaLista);
    await focused(waitingList());
  });

  it('changing the answers opens the questions again, and the phone returns to the list', async () => {
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    visit();
    await waitingList();
    await tap(t.mudar);
    expect(await screen.findByRole('button', { name: 'Diarista' })).toHaveAttribute('aria-pressed', 'true');
    await tap('Voltar do celular');
    await focused(waitingList());

    await tap(t.mudar);
    await question(t.oQue);
    await userEvent.clear(screen.getByLabelText(t.oQue));
    await sayWork('passadeira', 'Passadeira');
    expect(await screen.findByLabelText(t.onde)).toHaveValue('Lapa');
    await tap(kit.next);
    await sayName();
    await sayPhone();
    await tap(t.entrarNaLista);
    await focused(waitingList());
    expect(screen.getByText(t.naListaTexto('Passadeira', 'Lapa'))).toBeInTheDocument();
    expect(waiting).toMatchObject({ occupation_slug: 'passadeira' });
  });

  it('the place in the list survives a reload of the link, a change left halfway, and can always be left', async () => {
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    const first = visit('/pro/cadastro?ocupacao=diarista');
    await userEvent.click(await screen.findByRole('button', { name: t.mudar }));
    await tap('Diarista');
    await question(t.onde);
    first.unmount();
    visit('/pro/cadastro?ocupacao=diarista').unmount();
    const second = visit('/pro/cadastro?ocupacao=diarista');
    await userEvent.click(await screen.findByRole('button', { name: t.mudar }));
    await question(t.oQue);
    await tap(kit.back);
    await focused(waitingList());
    second.unmount();

    fake.tables.neighborhoods = BROKEN;
    visit();
    await userEvent.click(await screen.findByRole('button', { name: t.sair }));
    expect(await question(t.oQue)).toBeInTheDocument();
    expect(waiting).toBeNull();
  });

  it('a refusal to leave the list is told there', async () => {
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    fake.rpcs.leave_worker_waitlist = NO_NETWORK;
    visit();
    await userEvent.click(await screen.findByRole('button', { name: t.sair }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão/);
    expect(screen.getByRole('heading', { name: t.naListaTitulo })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.sair })).toBeEnabled();
  });

  it('the list keeps the name that was typed, also over the one of the account', async () => {
    profile = profileRow(USER_ID, { role: 'client', full_name: 'Ana', phone: '+5511912345678' });
    visit('/pro/cadastro?ocupacao=diarista');
    await sayDistrict();
    await tap(kit.next);
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Ana');
    await sayName(' Souza');
    await question(t.celular);
    await tap(t.entrarNaLista);
    await waitingList();
    expect(profile).toMatchObject({ full_name: 'Ana Souza' });
  });

  it('says so when the list could not be read, and a visitor back from the sign-in keeps the new answers', async () => {
    const works = fake.rpcs.my_worker_waitlist;
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    fake.rpcs.my_worker_waitlist = BROKEN;
    keep({ ...ANSWERS, occupationSlug: 'passadeira', signingIn: true });
    visit('/pro/cadastro', { entrou: true });
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    fake.rpcs.my_worker_waitlist = works;
    await userEvent.click(retry);
    expect(await screen.findByText(t.jaNaLista('Diarista'))).toBeInTheDocument();
    expect(screen.getByLabelText(t.celular)).toHaveValue('11 91234-5678');
    expect(screen.getByText(t.esperaTexto('Passadeira'))).toBeInTheDocument();
    await tap(t.voltarLista);
    await focused(waitingList());
  });

  it('an occupation that has not opened is not asked for its registry number', async () => {
    visit('/pro/cadastro?ocupacao=nutricionista');
    await sayDistrict('Moema');
    expect(await screen.findByText(t.esperaTexto('Nutricionista'))).toBeInTheDocument();
    expect(screen.getByText(kit.progress(2, 4))).toBeInTheDocument();
    await tap(kit.next);
    await sayName();
    await sayPhone();
    expect(screen.getByRole('button', { name: t.entrarNaLista })).toBeInTheDocument();
  });

  it('opens cardiology in Moema when the catalog is unrestricted and allows switching without a duplicate', async () => {
    state.featured = [];
    waiting = { occupation_slug: 'cardiologista', neighborhood_id: 'nb-moema', coverage: 'bairro' };
    visit();
    expect(await screen.findByRole('button', { name: t.abriuBotao })).toBeInTheDocument();
    expect(screen.queryByText(t.naListaTitulo)).not.toBeInTheDocument();
    await tap(t.trocar);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/entrar?next=%2Fpro%2Fganhos%23conta'));
    expect(calls('leave_worker_waitlist')).toEqual([]);
    expect(calls('start_provider')).toEqual([]);
  });

  it('who waits comes back to the list, and to the registration once the work opens', async () => {
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'bairro' };
    profile = profileRow(USER_ID, { role: 'client', full_name: 'Joana Lima', phone: '+5511912345678' });
    const first = visit();
    expect(await waitingList()).toBeInTheDocument();
    first.unmount();

    state.featured = ['diarista'];
    visit();
    await userEvent.click(await screen.findByRole('button', { name: t.abriuBotao }));
    await question(t.celular);
    await tap(t.criar);
    // The district and the reach told back then
    await waitFor(() => expect(calls('start_provider')[0]).toMatchObject({ p_occupation: 'diarista', p_neighborhood: 'nb-lapa', p_coverage: 'bairro' }));
  });
});

describe('who drives, while no ride is taken', () => {
  it.each(['motorista-de-aplicativo', 'taxista', 'mototaxista'])('a link with %s is held at the first question, which says why', async slug => {
    visit(`/pro/cadastro?ocupacao=${slug}`);
    await question(t.oQue);
    expect(screen.getByText('Ainda não abrimos para motoristas. Escolha outro trabalho que você faz.')).toHaveAttribute('role', 'status');
    await tap(kit.next);
    expect(screen.getByRole('alert')).toHaveTextContent(t.semCorridas);
    expect(await question(t.oQue)).toBeInTheDocument();
  });

  it('a tap on it does not turn the screen, and nothing says that it was understood', async () => {
    visit();
    await sayWork('sou taxista', 'Taxista');
    expect(await screen.findByText(t.semCorridas)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(t.entendi('Taxista'))).not.toBeInTheDocument();
    expect(await question(t.oQue)).toBeInTheDocument();
  });

  it('a draft kept with it comes back to the first question, and goes on once the rides open', async () => {
    keep({ ...ANSWERS, occupationSlug: 'taxista', registryNumber: '123456', registryUf: 'SP' });
    const closed = visit();
    expect(await screen.findByText(t.semCorridas)).toBeInTheDocument();
    expect(await question(t.oQue)).toBeInTheDocument();
    closed.unmount();

    forgetRideNetwork();
    fake.rpcs.ride_network_open = () => ok(true);
    visit();
    expect(await screen.findByText(t.entendi('Taxista'))).toBeInTheDocument();
    await tap(kit.next);
    expect(await question(t.registro)).toBeInTheDocument();
  });

  it('is never registered by the way back from the sign-in', async () => {
    keep({ ...ANSWERS, occupationSlug: 'taxista', registryNumber: '123456', registryUf: 'SP', signingIn: true });
    visit('/pro/cadastro', { entrou: true });
    expect(await screen.findByText(t.semCorridas)).toBeInTheDocument();
    expect(calls('start_provider')).toEqual([]);
  });

  it('is not told that it is closed before the answer about the rides arrives', async () => {
    let answer: (value: Result) => void = () => undefined;
    fake.rpcs.ride_network_open = () => new Promise<Result>(resolve => { answer = resolve; }) as unknown as Result;
    visit('/pro/cadastro?ocupacao=taxista');
    await waitFor(() => expect(calls('ride_network_open')).toHaveLength(1));
    expect(screen.queryByText(t.semCorridas)).not.toBeInTheDocument();
    await act(async () => answer(ok(true)));
    // The link answered the first question
    expect(await question(t.registro)).toBeInTheDocument();
    expect(screen.queryByText(t.semCorridas)).not.toBeInTheDocument();
  });

  it('says it once after "Continuar", and a tap on another work goes on by itself', async () => {
    visit();
    await sayWork('sou taxista', 'Taxista');
    await tap(kit.next);
    expect(screen.getAllByText(t.semCorridas).map(line => line.getAttribute('role') ?? line.closest('[role]')?.getAttribute('role'))).toEqual(['alert']);
    await userEvent.clear(screen.getByLabelText(t.oQue));
    await sayWork();
    await focused(question(t.outros));
  });

  it('says it on the complete list too', async () => {
    visit();
    await question(t.oQue);
    await tap(t.lista);
    await userEvent.type(screen.getByLabelText(t.listaRotulo), 'taxista');
    await userEvent.click(await screen.findByRole('button', { name: 'Taxista' }));
    expect(await screen.findByText(t.semCorridas)).toHaveAttribute('role', 'status');
    expect(await question(t.oQue)).toBeInTheDocument();
  });

  it('on the waiting list, is not told that the registration opened when only the work did', async () => {
    waiting = { occupation_slug: 'taxista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    const closed = visit();
    await waitingList();
    expect(screen.queryByRole('button', { name: t.abriuBotao })).not.toBeInTheDocument();
    closed.unmount();

    forgetRideNetwork();
    fake.rpcs.ride_network_open = () => ok(true);
    visit();
    expect(await screen.findByRole('button', { name: t.abriuBotao })).toBeInTheDocument();
  });
});

describe('rules of the registration', () => {
  it('drops the opening words that say nothing about the work', () => {
    expect(workPhrase('Trabalho com pintura')).toBe('pintura');
    expect(workPhrase('eu trabalho de pedreiro')).toBe('pedreiro');
    expect(workPhrase('Sou uma diarista')).toBe('diarista');
    expect(workPhrase('eu sou pintor')).toBe('pintor');
    expect(workPhrase('faço faxina')).toBe('faço faxina');
  });

  it('a name typed whole is the occupation, accents, capitals and opening words aside', () => {
    const guesses = ['diarista', 'baba'].map(slug => findOccupation(slug)!);
    expect(namedOccupation('Sou babá', guesses)?.slug).toBe('baba');
    expect(namedOccupation('BABA', guesses)?.slug).toBe('baba');
    expect(namedOccupation('diar', guesses)).toBeUndefined();
  });

  it('only the list of open services closes a work, never the place', () => {
    expect(isOpenFor('nutricionista', [])).toBe(true);
    expect(isOpenFor('nutricionista', ['diarista'])).toBe(false);
    expect(isOpenFor('diarista', ['diarista'])).toBe(true);
  });

  it('says what is missing, and a landline is not a mobile number', () => {
    const answers = { name: 'Ana', phone: '11 3222-1111', phrase: '', occupation: true, district: true, registryNumber: '', registryUf: '' };
    expect(checkWorker(answers, false)).toEqual({ celular: t.celularErro });
    expect(checkWorker({ ...answers, name: 'A'.repeat(121), phone: '11 91234-5678' }, false)).toEqual({ nome: t.nomeLongoErro });
    expect(checkWorker({ ...answers, phone: '11 91234-5678', occupation: false, district: false }, true)).toEqual({
      oque: t.oQueFalta, registro: t.registroNumeroErro, estado: t.registroEstadoErro, onde: t.ondeErro,
    });
    expect(checkWorker({ ...answers, phone: '11 91234-5678', occupation: false, phrase: 'trabalho com f' }, false)).toEqual({ oque: t.oQueFalta });
    expect(checkWorker({ ...answers, phone: '11 91234-5678', occupation: false, phrase: 'faxina' }, false)).toEqual({ oque: t.oQueToque });
    // Not asked on the screens: only the place that was said goes with it (DD246)
    expect(EMPTY_WORKER.coverage).toBe('bairro');
  });
});
