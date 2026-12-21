import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NEIGHBORHOODS, baseTables, ok, policyRow, profileRow, providerRow, ruleError, signInProvider, USER_ID, verificationPlanOf, type ProFake, type TableCall } from './fake';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { documentos } from '../../copy/trabalho/documentos';
import { EMPTY_WORKER, checkWorker, isOpenFor, servedDistricts, workPhrase } from '../../pages/pro/cadastroRapidoModel';

// The registration in one screen (plan QT-02), behind ui_journeys.trabalho.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', pilot: [] as string[], featured: [] as string[] }));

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
        pilotNeighborhoods: state.pilot,
        featuredOccupations: state.featured,
        uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: state.journey },
      }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

const NUTRITION = policyRow('nutricionista', { regulated: true, registry_name: 'CRN', verification: ['documento_selfie', 'registro_profissional'] });
const DISTRICTS = [
  ...NEIGHBORHOODS,
  { id: 'nb-saude', city: 'São Paulo', name: 'Saúde', slug: 'saude', zone: 'Sul' },
  { id: 'nb-moema', city: 'São Paulo', name: 'Moema', slug: 'moema', zone: 'Sul' },
];

let provider: ReturnType<typeof providerRow> | null;
let waiting: Record<string, unknown> | null;
let profile: Record<string, unknown>;

const calls = (name: string) => fake.rpcCalls.filter(c => c.name === name).map(c => c.args);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  state.journey = 'opt_in';
  state.pilot = [];
  state.featured = [];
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

const fillName = (name = 'Joana Lima') => userEvent.type(screen.getByLabelText(t.nome), name);
const fillPhone = () => userEvent.type(screen.getByLabelText(t.celular), '11 91234-5678');
const chooseDistrict = async (name: string) => {
  await userEvent.type(screen.getByLabelText(t.onde), name);
  await userEvent.click(await screen.findByRole('radio', { name }));
};

describe('registration in one screen (plan QT-02)', () => {
  it('four answers create the registration, without asking for a page address', async () => {
    renderPro('/pro/cadastro');
    await screen.findByLabelText(t.nome);
    // The four questions and nothing else to fill
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    expect(screen.queryByText(/Endereço da sua página/)).not.toBeInTheDocument();

    await fillName();
    await userEvent.type(screen.getByLabelText(t.oQue), 'faço faxina');
    await userEvent.click(await screen.findByRole('radio', { name: 'Diarista' }));
    await chooseDistrict('Lapa');
    expect(screen.getByRole('radio', { name: t.alcances.zona })).toBeChecked();
    await fillPhone();
    await userEvent.click(screen.getByRole('button', { name: t.criar }));

    await waitFor(() =>
      expect(calls('start_provider')).toEqual([
        { p_display_name: 'Joana Lima', p_occupation: 'diarista', p_neighborhood: 'nb-lapa', p_coverage: 'zona', p_registry_number: null, p_registry_uf: null },
      ]),
    );
    expect(profile).toMatchObject({ phone: '+5511912345678', full_name: 'Joana Lima' });
    // The next steps take the screen's place, and the address is not called "endereço"
    expect(await screen.findByRole('heading', { name: documentos.partes.documento.titulo })).toHaveFocus();
    expect(screen.queryByText(/Endereço da sua página/)).not.toBeInTheDocument();
    expect(localStorage.getItem('workeasy:rascunho:cadastro-trabalho')).toBeNull();
  });

  it('an occupation with a registry asks for two more answers', async () => {
    renderPro('/pro/cadastro?ocupacao=nutricionista');
    await screen.findByLabelText(t.registroNumero);
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
    await fillName();
    await chooseDistrict('Lapa');
    await fillPhone();
    await userEvent.type(screen.getByLabelText(t.registroNumero), '123456');
    await userEvent.click(screen.getByRole('button', { name: t.criar }));
    expect(screen.getByText(t.registroEstadoErro)).toBeInTheDocument();
    expect(calls('start_provider')).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: new RegExp(t.registroEstado) }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'São Paulo' }));
    await userEvent.click(screen.getByRole('button', { name: t.criar }));
    await waitFor(() => expect(calls('start_provider')[0]).toMatchObject({ p_registry_number: '123456', p_registry_uf: 'SP' }));
  });

  it('says what is missing next to each question and goes to the first', async () => {
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: t.criar }));
    const name = screen.getByLabelText(t.nome);
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(new RegExp(t.nomeErro));
    expect(screen.getByLabelText(t.oQue)).toHaveAccessibleDescription(t.oQueErro);
    expect(screen.getByLabelText(t.onde)).toHaveAccessibleDescription(t.ondeErro);
    expect(screen.getByLabelText(t.celular)).toHaveAccessibleDescription(/com DDD/);
    await fillName();
    expect(screen.queryByText(t.nomeErro)).not.toBeInTheDocument();
  });

  it('a visitor answers first, signs in, and finds the answers there', async () => {
    fake.session = null;
    const visit = renderPro('/pro/cadastro');
    await screen.findByLabelText(t.nome);
    await fillName();
    await userEvent.click(screen.getByRole('radio', { name: 'Diarista' }));
    await chooseDistrict('Lapa');
    await fillPhone();
    await userEvent.click(screen.getByRole('button', { name: t.entrar }));
    expect(screen.getByTestId('where')).toHaveTextContent(`/entrar?next=${encodeURIComponent('/pro/cadastro')}`);
    expect(calls('start_provider')).toEqual([]);
    visit.unmount();

    signInProvider(fake);
    renderPro('/pro/cadastro');
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Joana Lima');
    await userEvent.click(await screen.findByRole('button', { name: t.criar }));
    await waitFor(() => expect(calls('start_provider')).toHaveLength(1));
  });

  it('a link with another occupation goes over an older draft, and keeps a later choice', async () => {
    const plain = renderPro('/pro/cadastro');
    await screen.findByLabelText(t.nome);
    await fillName();
    plain.unmount();
    const link = renderPro('/pro/cadastro?ocupacao=passadeira');
    expect(await screen.findByRole('radio', { name: 'Passadeira' })).toBeChecked();
    expect(screen.getByLabelText(t.nome)).toHaveValue('Joana Lima');
    await userEvent.click(screen.getByRole('radio', { name: 'Diarista' }));
    link.unmount();
    renderPro('/pro/cadastro?ocupacao=passadeira');
    expect(await screen.findByRole('radio', { name: 'Diarista' })).toBeChecked();
  });

  it('who already had a draft registration is not told it was just created', async () => {
    provider = providerRow({ status: 'draft' });
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: documentos.partes.documento.titulo })).toBeInTheDocument();
    expect(screen.queryByText(documentos.criado)).not.toBeInTheDocument();
  });

  it('districts that do not load can be tried again, without blaming the person', async () => {
    const works = fake.tables.neighborhoods;
    fake.tables.neighborhoods = () => ({ data: null, error: { code: 'XX000', message: 'boom' } });
    renderPro('/pro/cadastro');
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(screen.queryByText(t.carregandoBairros)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.criar })).toBeDisabled();
    fake.tables.neighborhoods = works;
    await userEvent.click(retry);
    await waitFor(() => expect(screen.getByRole('button', { name: t.criar })).toBeEnabled());
  });

  it('the arrow keys reach every district', async () => {
    renderPro('/pro/cadastro');
    await userEvent.type(await screen.findByLabelText(t.onde), 'a');
    const names = () => within(screen.getByRole('group', { name: t.ondeLegenda })).getAllByRole<HTMLInputElement>('radio').map(r => r.value);
    await screen.findByRole('radio', { name: 'Lapa' });
    const before = names();
    await userEvent.click(within(screen.getByRole('group', { name: t.ondeLegenda })).getAllByRole('radio')[2]);
    expect(names()).toEqual(before);
  });

  it('"Outra coisa" opens the full list', async () => {
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: t.outraCoisa }));
    expect(screen.getByLabelText(t.outraCoisaRotulo)).toBeInTheDocument();
  });

  it('a refusal of the database stays on the screen with the answers', async () => {
    fake.rpcs.start_provider = () => ruleError('invalid_input');
    renderPro('/pro/cadastro?ocupacao=diarista');
    await screen.findByLabelText(t.nome);
    await fillName();
    await chooseDistrict('Lapa');
    await fillPhone();
    await userEvent.click(screen.getByRole('button', { name: t.criar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(t.nome)).toHaveValue('Joana Lima');
    expect(screen.getByRole('button', { name: t.criar })).toBeEnabled();
  });

  it('with the switch off, the old screen stays', async () => {
    state.journey = 'off';
    localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'off' }));
    renderPro('/pro/cadastro');
    expect(await screen.findByLabelText('Endereço da sua página')).toBeInTheDocument();
    expect(screen.queryByLabelText(t.oQue)).not.toBeInTheDocument();
  });
});

describe('outside the launch cell (plan, decision 2)', () => {
  beforeEach(() => {
    state.pilot = ['saude', 'moema'];
  });

  it('says there are no requests yet and keeps a place in the list, without a document', async () => {
    renderPro('/pro/cadastro?ocupacao=diarista');
    await screen.findByLabelText(t.nome);
    await fillName();
    await chooseDistrict('Lapa');
    expect(screen.getByText(t.esperaTitulo)).toBeInTheDocument();
    await fillPhone();
    await userEvent.click(screen.getByRole('button', { name: t.entrarNaLista }));
    expect(await screen.findByRole('heading', { name: t.naListaTitulo })).toHaveFocus();
    expect(calls('join_worker_waitlist')).toEqual([{ p_occupation: 'diarista', p_neighborhood: 'nb-lapa', p_coverage: 'zona' }]);
    expect(calls('start_provider')).toEqual([]);
    expect(profile).toMatchObject({ phone: '+5511912345678', full_name: 'Joana Lima' });

    await userEvent.click(screen.getByRole('button', { name: t.sair }));
    expect(await screen.findByLabelText(t.oQue)).toHaveValue('');
    expect(calls('leave_worker_waitlist')).toHaveLength(1);
  });

  it('the place in the list survives a reload of the link, a change left halfway, and can always be left', async () => {
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    const first = renderPro('/pro/cadastro?ocupacao=diarista');
    await userEvent.click(await screen.findByRole('button', { name: t.mudar }));
    expect(screen.getByText(t.jaNaLista('Diarista'))).toBeInTheDocument();
    first.unmount();
    const second = renderPro('/pro/cadastro?ocupacao=diarista');
    await userEvent.click(await screen.findByRole('button', { name: t.mudar }));
    await userEvent.click(screen.getByRole('button', { name: t.voltarLista }));
    expect(screen.getByRole('heading', { name: t.naListaTitulo })).toHaveFocus();
    second.unmount();

    fake.tables.neighborhoods = () => ({ data: null, error: { code: 'XX000', message: 'boom' } });
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: t.sair }));
    expect(await screen.findByLabelText(t.nome)).toBeInTheDocument();
    expect(waiting).toBeNull();
  });

  it('the list keeps the name that was typed, also over the one of the account', async () => {
    profile = profileRow(USER_ID, { role: 'client', full_name: 'Ana', phone: '+5511912345678' });
    renderPro('/pro/cadastro?ocupacao=diarista');
    const name = await screen.findByLabelText(t.nome);
    await waitFor(() => expect(name).toHaveValue('Ana'));
    await userEvent.type(name, ' Souza');
    await chooseDistrict('Lapa');
    await userEvent.click(screen.getByRole('button', { name: t.entrarNaLista }));
    await screen.findByRole('heading', { name: t.naListaTitulo });
    expect(profile).toMatchObject({ full_name: 'Ana Souza' });
  });

  it('says so when the list could not be read, and a visitor back from sign-in keeps the new answers', async () => {
    const works = fake.rpcs.my_worker_waitlist;
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'zona' };
    fake.rpcs.my_worker_waitlist = () => ({ data: null, error: { code: 'XX000', message: 'boom' } });
    localStorage.setItem(
      'workeasy:rascunho:cadastro-trabalho',
      JSON.stringify({ savedAt: Date.now(), value: { ...EMPTY_WORKER, name: 'Joana', occupationSlug: 'passadeira', signingIn: true } }),
    );
    renderPro('/pro/cadastro');
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    fake.rpcs.my_worker_waitlist = works;
    await userEvent.click(retry);
    expect(await screen.findByText(t.jaNaLista('Diarista'))).toBeInTheDocument();
    expect(screen.getByLabelText(t.nome)).toHaveValue('Joana');
  });

  it('someone from outside who goes to the whole city is inside the cell', async () => {
    renderPro('/pro/cadastro?ocupacao=diarista');
    await screen.findByLabelText(t.nome);
    await chooseDistrict('Lapa');
    expect(screen.getByRole('button', { name: t.entrarNaLista })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: t.alcances.cidade }));
    expect(screen.getByRole('button', { name: t.criar })).toBeInTheDocument();
    expect(screen.queryByText(t.esperaTitulo)).not.toBeInTheDocument();
  });

  it('a profession outside the cell is not asked for its registry number', async () => {
    renderPro('/pro/cadastro?ocupacao=nutricionista');
    await screen.findByLabelText(t.nome);
    await chooseDistrict('Moema');
    expect(screen.getByRole('button', { name: t.entrarNaLista })).toBeInTheDocument();
    expect(screen.queryByLabelText(t.registroNumero)).not.toBeInTheDocument();
  });

  it('who waits comes back to the list, and to the registration once the district opens', async () => {
    waiting = { occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', coverage: 'bairro' };
    const first = renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.naListaTitulo })).toBeInTheDocument();
    first.unmount();

    state.pilot = ['saude', 'lapa'];
    renderPro('/pro/cadastro');
    await userEvent.click(await screen.findByRole('button', { name: t.abriuBotao }));
    expect(await screen.findByRole('button', { name: t.criar })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Lapa' })).toBeChecked();
  });
});

describe('rules of the one-screen registration', () => {
  it('drops the opening words that say nothing about the work', () => {
    expect(workPhrase('Trabalho com pintura')).toBe('pintura');
    expect(workPhrase('eu trabalho de pedreiro')).toBe('pedreiro');
    expect(workPhrase('faço faxina')).toBe('faço faxina');
  });

  it('the reach gives the same districts as the database', () => {
    const [lapa] = DISTRICTS;
    expect(servedDistricts(lapa, 'bairro', DISTRICTS)).toEqual(['lapa']);
    expect(servedDistricts(lapa, 'zona', DISTRICTS)).toEqual(['lapa', 'pinheiros']);
    expect(servedDistricts(lapa, 'cidade', DISTRICTS)).toHaveLength(DISTRICTS.length);
    expect(servedDistricts({ ...lapa, zone: null }, 'zona', DISTRICTS)).toEqual(['lapa']);
  });

  it('without a cell, or with one that matches nothing, every district is open', () => {
    expect(isOpenFor('nutricionista', ['lapa'], [], [], DISTRICTS)).toBe(true);
    expect(isOpenFor('nutricionista', ['lapa'], ['errado'], [], DISTRICTS)).toBe(true);
    expect(isOpenFor('nutricionista', ['saude'], ['saude'], [], DISTRICTS)).toBe(false);
    expect(isOpenFor('nutricionista', ['saude'], ['saude'], ['nutricionista'], DISTRICTS)).toBe(true);
  });

  it('a landline is not a WhatsApp number', () => {
    const answers = { name: 'Ana', phone: '11 3222-1111', occupation: true, district: true, registryNumber: '', registryUf: '' };
    expect(checkWorker(answers, false)).toEqual({ celular: t.celularErro });
    expect(checkWorker({ ...answers, name: 'A'.repeat(121), phone: '11 91234-5678' }, false)).toEqual({ nome: t.nomeLongoErro });
    expect(EMPTY_WORKER.coverage).toBe('zona');
  });
});
