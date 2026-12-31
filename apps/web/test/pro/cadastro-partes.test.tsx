import { Suspense } from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { kit } from '../../copy/comum/kit';
import { cadastroRapido } from '../../copy/trabalho/cadastro';
import { documentos } from '../../copy/trabalho/documentos';
import { meuCadastro as t } from '../../copy/trabalho/meuCadastro';
import { NEIGHBORHOODS, acceptedConsents, baseTables, functionData, functionError, occupationRow, ok, policyRow, providerRow, signInProvider, verificationPlanOf, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../lib/imageMetadata', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/imageMetadata')>()),
  stripImageMetadata: async (file: File) => file,
}));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const fake = supabase as unknown as ProFake;

const offline = { data: null, error: { message: 'offline' } };
let provider: Record<string, unknown>;
let documents: Array<Record<string, unknown>>;
let verification: string[];
/** Ids of the neighborhoods of the person. */
let occupations: Array<Record<string, unknown>>;
let consents: Array<Record<string, unknown>>;

const stored = (step: string, extra: object = {}) => ({
  id: `doc-${step}`, step, part: null, storage_path: `prov-1/${step}`, status: 'accepted', rejection_reason: null, expires_at: null, created_at: '2026-10-22T12:00:00Z', ...extra,
});
const calls = (table: string, op: TableCall['op']) => fake.tableCalls.filter(call => call.table === table && call.op === op);
const part = (name: keyof typeof t.partes) => screen.findByRole('heading', { level: 2, name: t.partes[name] });
/** A row that opens in place: the text of its title and whether it is open. */
const fold = (name: string) => screen.getByText((_, element) => element?.tagName === 'SUMMARY' && element.textContent!.startsWith(name)).closest('details')!;
const openFold = (name: string) => userEvent.click(fold(name).querySelector('summary')!);

/** Two screens in the history, and the phone's Back. */
const visit = (...entries: string[]) => {
  const Device = () => {
    const navigate = useNavigate();
    const { pathname, search } = useLocation();
    return (
      <>
        <p data-testid="address">{`${pathname}${search}`}</p>
        <button type="button" onClick={() => navigate(-1)}>voltar do aparelho</button>
      </>
    );
  };
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Suspense fallback={null}>
          <Routes>
            {proRoutes}
            <Route path="*" element={null} />
          </Routes>
        </Suspense>
        <Device />
      </MemoryRouter>
    </AuthProvider>,
  );
};
const address = () => screen.getByTestId('address').textContent;

/** What was brought into view, in order. jsdom has no layout, so it has no scrolling of its own. */
const watchScroll = () => {
  const shown: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) { shown.push(this); };
  onTestFinished(() => void Reflect.deleteProperty(Element.prototype, 'scrollIntoView'));
  return shown;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  URL.createObjectURL = () => 'blob:previa';
  URL.revokeObjectURL = () => undefined;
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  provider = providerRow({ status: 'approved' });
  verification = ['documento_selfie', 'cadastro_fiscal'];
  documents = [
    stored('documento_selfie', { id: 'doc-frente', part: 'documento' }),
    stored('documento_selfie', { id: 'doc-selfie', part: 'selfie' }),
    stored('cadastro_fiscal'),
  ];
  occupations = [occupationRow('diarista')];
  consents = acceptedConsents();
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    providers: call => {
      if (call.op === 'update') provider = { ...provider, ...(call.payload as object) };
      return ok(provider);
    },
    consents: call => (call.op === 'insert' ? ok({ id: 'c-new', at: '2026-12-25T12:00:00Z', ...(call.payload as object) }) : ok(consents)),
    provider_occupations: () => ok(occupations),
    occupation_policies: () => ok([policyRow('diarista', { verification })]),
    provider_documents: call => {
      if (call.op === 'delete') documents = documents.filter(doc => doc.id !== call.filters[0][2]);
      return ok(documents);
    },
  };
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(verification, documents, false));
  fake.functionsHandlers['provider-document-upload'] = body => {
    const form = body as FormData;
    const row = stored(String(form.get('step')), { id: 'doc-novo', part: form.get('part'), status: 'submitted', created_at: '2026-12-25T12:00:00Z' });
    documents = [row, ...documents.filter(doc => !(doc.step === row.step && doc.part === row.part))];
    return functionData(row);
  };
});

describe('the registration of who was approved: a short list and one screen for each part', () => {
  it('says that the answers given again, signed out, change nothing, and forgets them', async () => {
    const answers = { savedAt: Date.now(), value: { phrase: 'faxina', occupationSlug: 'passadeira', name: 'Outro Nome', signingIn: true } };
    localStorage.setItem('workeasy:rascunho:cadastro-trabalho', JSON.stringify(answers));
    const start = vi.fn(() => ok(null));
    fake.rpcs.start_provider = start;
    const first = renderPro('/pro/cadastro');
    expect(await screen.findByText(t.jaTinha)).toHaveFocus();
    expect(start).not.toHaveBeenCalled();
    first.unmount();
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: documentos.aprovadoTitulo })).toBeInTheDocument();
    expect(screen.queryByText(t.jaTinha)).not.toBeInTheDocument();
  });

  it('says that it was approved and lists the four parts, with where each one stands', async () => {
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { level: 1, name: t.titulo })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: documentos.aprovadoTitulo })).toBeInTheDocument();
    expect(screen.getByText(t.aprovadoTexto)).toBeInTheDocument();
    const rows = within(screen.getByRole('region', { name: t.mudar })).getAllByRole('link');
    expect(rows.map(row => [row.getAttribute('href'), row.textContent])).toEqual([
      ['/pro/cadastro?parte=servicos', `${t.partes.servicos}Diarista`],
      ['/pro/cadastro?parte=nome', `${t.partes.nome}Ana Souza`],
      ['/pro/cadastro?parte=bairros', `${t.partes.bairros}Lapa`],
      ['/pro/cadastro?parte=documentos', `${t.partes.documentos}${t.tudoEnviado}`],
      ['/p/ana-souza', t.verPagina],
    ]);
    // The steps of who is still registering, and the status in office words, are gone
    expect(document.body.textContent).not.toMatch(/Enviar para análise|Situação do cadastro/);
  });

  it('says every service of the person, the main one first', async () => {
    occupations = [occupationRow('diarista'), occupationRow('passadeira', { is_primary: false })];
    renderPro('/pro/cadastro');
    await screen.findByRole('region', { name: t.mudar });
    expect(screen.getByRole('link', { name: new RegExp(t.partes.servicos) })).toHaveTextContent('Diarista, Passadeira');
  });

  it('who waits for the answer has the same list, without a page that nobody sees yet', async () => {
    provider = providerRow({ status: 'pending_review', base_neighborhood_id: null });
    documents = documents.map(doc => ({ ...doc, status: 'submitted' }));
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: documentos.enviadoTitulo })).toBeInTheDocument();
    expect(screen.getByText(documentos.enviadoTexto)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: new RegExp(t.partes.bairros) })).toHaveTextContent(t.faltaLugar);
    expect(screen.queryByRole('link', { name: t.verPagina })).not.toBeInTheDocument();
    // Without a place no request arrives
    expect(screen.getByRole('link', { name: documentos.escolherBairros })).toHaveAttribute('href', '/pro/cadastro?parte=bairros');
  });

  it('tells who switched the requests off, and who still waits for the occupation to be checked', async () => {
    provider = providerRow({ status: 'approved', accepts_platform_requests: false });
    const off = renderPro('/pro/cadastro');
    expect(await screen.findByText(t.semPedidos)).toBeInTheDocument();
    off.unmount();
    provider = providerRow({ status: 'approved' });
    occupations = [occupationRow('diarista', { approved: false })];
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.faltaProfissao)).toBeInTheDocument();
    expect(screen.queryByText(t.aprovadoTexto)).not.toBeInTheDocument();
  });

  it('a suspended person reads what it means and whom to talk to', async () => {
    provider = providerRow({ status: 'suspended' });
    renderPro('/pro/cadastro');
    expect(await screen.findByRole('heading', { name: t.suspensoTitulo })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: documentos.pessoa })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.mudar })).not.toBeInTheDocument();
  });

  it('a part opens with the focus on its name, and both ways back return to the list', async () => {
    visit('/antes', '/pro/cadastro');
    await userEvent.click(await screen.findByRole('link', { name: new RegExp(t.partes.bairros) }));
    expect(await part('bairros')).toHaveFocus();
    expect(address()).toBe('/pro/cadastro?parte=bairros');
    await userEvent.click(screen.getByRole('button', { name: kit.back }));
    expect(await screen.findByRole('heading', { level: 1, name: t.titulo })).toHaveFocus();
    expect(address()).toBe('/pro/cadastro');

    await userEvent.click(await screen.findByRole('link', { name: new RegExp(t.partes.nome) }));
    expect(await part('nome')).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'voltar do aparelho' }));
    expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'voltar do aparelho' }));
    expect(address()).toBe('/antes');
  });

  it('a part opened by its address goes back to the registration, not out of the app', async () => {
    visit('/pro/cadastro?parte=bairros');
    await part('bairros');
    await userEvent.click(screen.getByRole('button', { name: kit.back }));
    expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
    expect(address()).toBe('/pro/cadastro');
  });

  it('a part that does not exist opens the registration', async () => {
    for (const unknown of ['toString', 'xyz', '']) {
      const view = renderPro(`/pro/cadastro?parte=${unknown}`);
      expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
      view.unmount();
    }
  });

  it('a draft also says what the person does, and links to the name and the neighborhoods', async () => {
    provider = providerRow({ status: 'draft' });
    documents = [];
    renderPro('/pro/cadastro');
    expect(await screen.findByText(t.oQueFaz('Diarista'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.partes.servicos })).toHaveAttribute('href', '/pro/cadastro?parte=servicos');
    expect(screen.getByRole('link', { name: t.partes.nome })).toHaveAttribute('href', '/pro/cadastro?parte=nome');
    expect(screen.getByRole('link', { name: t.partes.bairros })).toHaveAttribute('href', '/pro/cadastro?parte=bairros');
  });

  it('a draft reaches a part by its address too', async () => {
    provider = providerRow({ status: 'draft' });
    documents = [];
    renderPro('/pro/cadastro?parte=bairros');
    expect(await part('bairros')).toBeInTheDocument();
    expect(await screen.findByLabelText(t.lugar.rotulo)).toBeInTheDocument();
  });

  it('the address of the whole registration of before (?ver=tudo) opens the list, and a part of it the part (DD250)', async () => {
    const list = renderPro('/pro/cadastro?ver=tudo');
    expect(await list.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('2. Onde você está')).not.toBeInTheDocument();
    list.unmount();
    renderPro('/pro/cadastro?ver=tudo&parte=nome');
    expect(await part('nome')).toBeInTheDocument();
  });
});

describe('what the person does: the main service and the others (DD252)', () => {
  const s = t.servicos;
  const mainList = () => screen.findByRole('list', { name: s.principal });
  const othersList = () => screen.getByRole('list', { name: cadastroRapido.outrosOpcoes });
  const names = (list: HTMLElement) => within(list).getAllByRole('button').map(button => button.textContent);
  const save = () => userEvent.click(screen.getByRole('button', { name: t.nome.salvar }));
  const saved = () => fake.rpcCalls.filter(call => call.name === 'save_my_occupations').map(call => call.args);
  beforeEach(() => {
    occupations = [occupationRow('diarista'), occupationRow('passadeira', { is_primary: false })];
    fake.tables.occupation_policies = call => {
      const wanted = (call.filters.find(([op]) => op === 'in')?.[2] ?? []) as string[];
      return ok([
        policyRow('diarista', { verification }), policyRow('pintor'),
        policyRow('nutricionista', { regulated: true, registry_name: 'CRN', verification: ['documento_selfie', 'registro_profissional'] }),
      ].filter(row => wanted.includes(row.occupation_slug as string)));
    };
    fake.rpcs.save_my_occupations = () => ok(null);
  });

  it('the main service changes with a tap, and the one of before becomes one of the others', async () => {
    renderPro('/pro/cadastro?parte=servicos');
    expect(await part('servicos')).toBeInTheDocument();
    expect(within(await mainList()).getByRole('button', { pressed: true })).toHaveTextContent('Diarista');
    // The main one is never offered as another one too
    expect(names(othersList())).not.toContain('Diarista');
    await userEvent.click(within(await mainList()).getByRole('button', { name: 'Passadeira' }));
    expect(names(othersList())).not.toContain('Passadeira');
    expect(within(othersList()).getByRole('button', { name: 'Diarista' })).toHaveAttribute('aria-pressed', 'true');
    await save();
    expect(saved()).toEqual([{ p_primary: 'passadeira', p_others: ['diarista'], p_registries: {} }]);
    // Saved: back to the list, as with the place
    expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
  });

  it('adds and takes off others, and says what each one means before saving', async () => {
    renderPro('/pro/cadastro?parte=servicos');
    await mainList();
    await userEvent.click(within(othersList()).getByRole('button', { name: 'Pintor' }));
    expect(screen.getByText(s.entra('Pintor'))).toBeInTheDocument();
    await userEvent.click(within(othersList()).getByRole('button', { name: 'Passadeira' }));
    expect(screen.getByText(s.sai('Passadeira'))).toHaveAttribute('role', 'status');
    await save();
    await waitFor(() => expect(saved()).toEqual([{ p_primary: 'diarista', p_others: ['pintor'], p_registries: {} }]));
  });

  it('asks for the number of a new service that needs one, and says when it is missing', async () => {
    renderPro('/pro/cadastro?parte=servicos');
    await mainList();
    await userEvent.click(screen.getByRole('button', { name: cadastroRapido.outrosProcurar }));
    await userEvent.type(screen.getByLabelText(cadastroRapido.listaRotulo), 'nutricionista');
    await userEvent.click((await screen.findAllByRole('button', { name: /^Nutricionista/ }))[0]);
    expect(await screen.findByRole('heading', { name: s.registroDe('Nutricionista') })).toBeInTheDocument();
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(s.faltaRegistro('Nutricionista'));
    expect(saved()).toEqual([]);
    await userEvent.type(screen.getByLabelText(cadastroRapido.registroNumero), ' 123 ');
    await userEvent.click(screen.getByRole('button', { name: new RegExp(cadastroRapido.registroEstado) }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'São Paulo' }));
    await save();
    await waitFor(() =>
      expect(saved()).toEqual([{ p_primary: 'diarista', p_others: ['passadeira', 'nutricionista'], p_registries: { nutricionista: { number: '123', uf: 'SP' } } }]));
  });

  it('a refusal keeps the answers on the screen', async () => {
    fake.rpcs.save_my_occupations = () => offline;
    renderPro('/pro/cadastro?parte=servicos');
    await userEvent.click(within(await mainList()).getByRole('button', { name: 'Passadeira' }));
    await save();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(within(await mainList()).getByRole('button', { pressed: true })).toHaveTextContent('Passadeira');
    expect(screen.getByRole('button', { name: t.nome.salvar })).toBeEnabled();
  });

  it('a service that left the catalog says so, and can be kept or replaced', async () => {
    occupations = [occupationRow('azulejista')];
    renderPro('/pro/cadastro?parte=servicos');
    expect(within(await mainList()).getByRole('button', { name: /^Azulejista/ })).toHaveTextContent(s.juntou('Pedreiro'));
    await userEvent.click(within(othersList()).getByRole('button', { name: 'Pedreiro' }));
    await userEvent.click(within(await mainList()).getByRole('button', { name: 'Pedreiro' }));
    await save();
    await waitFor(() => expect(saved()).toEqual([{ p_primary: 'pedreiro', p_others: ['azulejista'], p_registries: {} }]));
  });

  it('one that is not part of another only says that it left', async () => {
    occupations = [occupationRow('armador-de-ferro')];
    renderPro('/pro/cadastro?parte=servicos');
    expect(within(await mainList()).getByRole('button', { name: /^Armador/ })).toHaveTextContent(s.saiu);
  });

  it('while the team reviews, the services are only read', async () => {
    provider = providerRow({ status: 'pending_review' });
    renderPro('/pro/cadastro?parte=servicos');
    expect(await screen.findByText(s.emAnalise)).toBeInTheDocument();
    expect(screen.getByText(t.oQueFaz('Diarista, Passadeira'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.nome.salvar })).not.toBeInTheDocument();
  });
});

describe('name and presentation', () => {
  const name = () => screen.findByLabelText(t.nome.nome);
  const save = () => userEvent.click(screen.getByRole('button', { name: t.nome.salvar }));

  it('saves the name, the presentation and whether new requests arrive', async () => {
    renderPro('/pro/cadastro?parte=nome');
    expect(await name()).toHaveValue('Ana Souza');
    expect(screen.queryByText(t.nome.faltaSalvar)).not.toBeInTheDocument();
    const requests = screen.getByRole('checkbox', { name: t.nome.receber });
    expect(requests).toBeChecked();
    expect(requests).toHaveAccessibleDescription(t.nome.receberDica);
    await userEvent.type(screen.getByLabelText(t.nome.apresentacao), 'Faço faxina há 12 anos.');
    await userEvent.click(requests);
    expect(screen.getByText(t.nome.faltaSalvar)).toBeInTheDocument();
    await save();
    expect(await screen.findByText(t.nome.salvo)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(t.nome.faltaSalvar)).not.toBeInTheDocument();
    expect(calls('providers', 'update')[0].payload).toMatchObject({ display_name: 'Ana Souza', bio: 'Faço faxina há 12 anos.', accepts_platform_requests: false });
  });

  it('asks for the name next to the field, and brings both into view', async () => {
    const shown = watchScroll();
    renderPro('/pro/cadastro?parte=nome');
    await userEvent.clear(await name());
    await save();
    expect(await name()).toHaveFocus();
    expect(shown.at(-1)).toContainElement(await name());
    expect(shown.at(-1)).toContainElement(screen.getByText(t.nome.nomeErro));
    expect(await name()).toBeInvalid();
    expect(await name()).toHaveAccessibleDescription(`${t.nome.nomeDica} ${t.nome.nomeErro}`);
    expect(calls('providers', 'update')).toHaveLength(0);
    await userEvent.type(await name(), 'Ana');
    expect(await name()).toBeValid();
  });

  it('a failure of the network loses nothing, not even after leaving and coming back', async () => {
    const works = fake.tables.providers;
    fake.tables.providers = call => (call.op === 'update' ? offline : works(call));
    const view = renderPro('/pro/cadastro?parte=nome');
    await userEvent.type(await screen.findByLabelText(t.nome.apresentacao), 'Trabalho com capricho.');
    await save();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(t.nome.salvo)).not.toBeInTheDocument();
    view.unmount();

    fake.tables.providers = works;
    renderPro('/pro/cadastro?parte=nome');
    expect(await screen.findByLabelText(t.nome.apresentacao)).toHaveValue('Trabalho com capricho.');
    // What the fields show is not in force yet, and the screen says so
    expect(screen.getByText(t.nome.faltaSalvar)).toBeInTheDocument();
    await save();
    expect(await screen.findByText(t.nome.salvo)).toBeInTheDocument();
    expect(provider).toMatchObject({ bio: 'Trabalho com capricho.' });
  });
});

describe('where the person is (DD246)', () => {
  const place = () => screen.findByLabelText<HTMLInputElement>(t.lugar.rotulo);
  const save = () => userEvent.click(screen.getByRole('button', { name: t.nome.salvar }));
  const another = async (typed: string, name: string) => {
    await userEvent.clear(await place());
    await userEvent.type(await place(), typed);
    await userEvent.click(await screen.findByRole('button', { name }));
  };

  it('shows the place kept, says that it limits nothing, and saves another one found by its popular name', async () => {
    visit('/pro/cadastro', '/pro/cadastro?parte=bairros');
    await waitFor(async () => expect(await place()).toHaveValue('Lapa'));
    expect(screen.getByText(t.lugar.texto)).toBeInTheDocument();
    await another('vila mada', 'Vila Madalena (Pinheiros)');
    await save();
    // Back to where the person was, with the new place on the list
    expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
    expect(calls('providers', 'update').map(call => call.payload)).toEqual([{ base_neighborhood_id: 'nb-pinheiros' }]);
    expect(calls('provider_neighborhoods', 'insert')).toEqual([]);
  });

  it('asks for the place next to the field, and saves nothing without it', async () => {
    provider = providerRow({ status: 'approved', base_neighborhood_id: null });
    renderPro('/pro/cadastro?parte=bairros');
    await place();
    await save();
    expect(await screen.findByText(t.lugar.falta)).toBeInTheDocument();
    expect(await place()).toBeInvalid();
    expect(calls('providers', 'update')).toEqual([]);
  });

  it('a failure keeps the answer on the screen, and the list can be tried again', async () => {
    const works = fake.tables.providers;
    fake.tables.providers = call => (call.op === 'update' ? offline : works(call));
    fake.tables.neighborhoods = () => offline;
    renderPro('/pro/cadastro?parte=bairros');
    await screen.findByRole('alert');
    fake.tables.neighborhoods = () => ok(NEIGHBORHOODS);
    await userEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }));
    await waitFor(async () => expect(await place()).toHaveValue('Lapa'));
    await another('santana', 'Santana');
    await save();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(await place()).toHaveValue('Santana');
    expect(screen.getByRole('button', { name: t.nome.salvar })).toBeEnabled();
  });
});

describe('the documents', () => {
  const file = (name = 'cpf.jpg', type = 'image/jpeg') => new File(['foto'], name, { type });
  const choose = async (row: HTMLElement, chosen = file()) => {
    await userEvent.click(within(row).getByRole('button', { name: documentos.arquivo }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"][hidden]')!;
    Object.defineProperty(input, 'files', { value: [chosen], configurable: true });
    await act(async () => {
      fireEvent.change(input);
    });
  };

  it('shows each file by its everyday name and where it stands, and sends another in its place', async () => {
    renderPro('/pro/cadastro?parte=documentos');
    expect(await screen.findByText(t.documentos.texto)).toBeInTheDocument();
    expect(fold(documentos.partes.documento.titulo)).toHaveTextContent(t.documentos.estados.accepted);
    expect(fold(t.documentos.selfie)).toHaveTextContent(t.documentos.estados.accepted);
    const cpf = fold(documentos.nomes.cadastro_fiscal);
    await openFold(documentos.nomes.cadastro_fiscal);
    expect(within(cpf).getByText(t.documentos.enviadoEm('22/10/2026'))).toBeInTheDocument();
    // What the team already accepted is not taken away, only replaced
    expect(within(cpf).queryByRole('button', { name: t.documentos.remover })).not.toBeInTheDocument();
    expect(within(cpf).queryByRole('button', { name: documentos.arquivo })).not.toBeInTheDocument();
    await userEvent.click(within(cpf).getByRole('button', { name: t.documentos.enviarOutro }));
    await choose(cpf);
    await userEvent.click(await within(cpf).findByRole('button', { name: documentos.usar }));
    expect(await within(cpf).findByText(t.documentos.recebido)).toHaveFocus();
    expect(await within(cpf).findByText(t.documentos.enviadoEm('25/12/2026'))).toBeInTheDocument();
    expect(cpf.querySelector('summary')).toHaveTextContent(t.documentos.estados.submitted);
    expect(within(cpf).queryByRole('button', { name: documentos.arquivo })).not.toBeInTheDocument();
    // Sending one more is a new start: the news of the last one goes away
    await userEvent.click(within(cpf).getByRole('button', { name: t.documentos.enviarOutro }));
    expect(within(cpf).getByRole('button', { name: documentos.arquivo })).toBeInTheDocument();
    expect(within(cpf).queryByText(t.documentos.recebido)).not.toBeInTheDocument();
  });

  it('a refused file says why and asks for another at once', async () => {
    documents = [...documents.slice(0, 2), stored('cadastro_fiscal', { status: 'rejected', rejection_reason: 'Foto tremida' })];
    renderPro('/pro/cadastro?parte=documentos');
    await screen.findByText(t.documentos.texto);
    const cpf = fold(documentos.nomes.cadastro_fiscal);
    expect(cpf).toHaveTextContent(t.documentos.estados.rejected);
    await openFold(documentos.nomes.cadastro_fiscal);
    expect(within(cpf).getByText(documentos.recusado('Foto tremida'))).toBeInTheDocument();
    expect(within(cpf).getByRole('button', { name: documentos.arquivo })).toBeInTheDocument();
  });

  it('a draft may take back what it sent, after a question', async () => {
    provider = providerRow({ status: 'draft' });
    documents = [stored('cadastro_fiscal', { status: 'submitted' })];
    renderPro('/pro/cadastro?parte=documentos');
    await screen.findByText(t.documentos.texto);
    const cpf = fold(documentos.nomes.cadastro_fiscal);
    await openFold(documentos.nomes.cadastro_fiscal);
    await userEvent.click(within(cpf).getByRole('button', { name: t.documentos.remover }));
    expect(documents).toHaveLength(1);
    await userEvent.click(within(cpf).getByRole('button', { name: t.documentos.removerSim }));
    expect(await within(cpf).findByText(t.documentos.removido)).toHaveFocus();
    expect(fake.removed).toEqual([expect.objectContaining({ paths: ['prov-1/cadastro_fiscal'] })]);
    expect(await within(cpf).findByRole('button', { name: documentos.arquivo })).toBeInTheDocument();
    expect(cpf.querySelector('summary')).toHaveTextContent(t.documentos.estados.missing);
  });

  it.each(['pending_review', 'approved', 'suspended'] as const)('nothing the team did not read yet is taken back once the registration is %s', async status => {
    provider = providerRow({ status });
    documents = [stored('cadastro_fiscal', { status: 'submitted' })];
    renderPro('/pro/cadastro?parte=documentos');
    await screen.findByText(t.documentos.texto);
    await openFold(documentos.nomes.cadastro_fiscal);
    const cpf = fold(documentos.nomes.cadastro_fiscal);
    expect(within(cpf).getByText(t.documentos.enviadoEm('22/10/2026'))).toBeInTheDocument();
    expect(within(cpf).queryByRole('button', { name: t.documentos.remover })).not.toBeInTheDocument();
  });

  it('a draft may also take back a file it is no longer asked for', async () => {
    // With the stages on, a draft is asked only for the photo document and the selfie
    provider = providerRow({ status: 'draft' });
    verification = ['documento_selfie', 'antecedentes'];
    documents = [stored('antecedentes', { status: 'submitted' })];
    fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(verification, documents, true));
    renderPro('/pro/cadastro?parte=documentos');
    await screen.findByText(t.documentos.texto);
    await openFold(documentos.nomes.antecedentes);
    expect(within(fold(documentos.nomes.antecedentes)).getByRole('button', { name: t.documentos.remover })).toBeInTheDocument();
  });

  it('a failure when removing or sending stays in the row of that file', async () => {
    provider = providerRow({ status: 'draft' });
    documents = [stored('cadastro_fiscal', { status: 'submitted' })];
    const works = fake.tables.provider_documents;
    fake.tables.provider_documents = call => (call.op === 'delete' ? offline : works(call));
    fake.functionsHandlers['provider-document-upload'] = () => functionError(503, 'server_error', 'Fora do ar');
    renderPro('/pro/cadastro?parte=documentos');
    await screen.findByText(t.documentos.texto);
    const cpf = fold(documentos.nomes.cadastro_fiscal);
    await openFold(documentos.nomes.cadastro_fiscal);
    await userEvent.click(within(cpf).getByRole('button', { name: t.documentos.remover }));
    await userEvent.click(within(cpf).getByRole('button', { name: t.documentos.removerSim }));
    expect(await within(cpf).findByRole('alert')).toBeInTheDocument();
    expect(documents).toHaveLength(1);

    const front = fold(documentos.partes.documento.titulo);
    await openFold(documentos.partes.documento.titulo);
    await choose(front);
    await userEvent.click(await within(front).findByRole('button', { name: documentos.usar }));
    expect(await within(front).findByRole('alert')).toBeInTheDocument();
    // The photo is still there to send again
    expect(within(front).getByRole('button', { name: documentos.usar })).toBeEnabled();
  });

  it('a certificate without its consent asks for the consent again', async () => {
    verification = ['documento_selfie', 'antecedentes'];
    documents = [...documents.slice(0, 2), stored('antecedentes')];
    consents = [...consents, { id: 'c-retirada', user_id: 'prov-1', purpose: 'background_check', version: 'x', granted: false, at: '2026-12-20T10:00:00Z' }];
    renderPro('/pro/cadastro?parte=documentos');
    await screen.findByText(t.documentos.texto);
    const certificate = fold(documentos.nomes.antecedentes);
    expect(certificate).toHaveTextContent(t.documentos.semAutorizacao);
    await openFold(documentos.nomes.antecedentes);
    expect(within(certificate).getByText(documentos.antecedentes.retirada)).toBeInTheDocument();
    expect(within(certificate).getByRole('heading', { name: documentos.antecedentes.pergunta })).toBeInTheDocument();
  });

  it('says when nothing is asked, and tries again when the list does not load', async () => {
    verification = [];
    documents = [];
    const works = fake.rpcs.provider_verification_plan;
    fake.rpcs.provider_verification_plan = () => offline;
    renderPro('/pro/cadastro?parte=documentos');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fake.rpcs.provider_verification_plan = works;
    await userEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }));
    expect(await screen.findByText(t.documentos.nenhum)).toBeInTheDocument();
  });
});

describe('the registry the team refused', () => {
  const number = () => screen.findByLabelText(t.registro.numero);
  const send = () => userEvent.click(screen.getByRole('button', { name: t.registro.enviar }));
  beforeEach(() => {
    occupations = [occupationRow('enfermeiro', { registry_number: '12345', registry_uf: 'SP', registry_status: 'rejected' })];
  });

  it('is corrected on its own screen and goes back to the team', async () => {
    const shown = watchScroll();
    visit('/pro/cadastro', '/pro/cadastro?parte=registro');
    expect(await number()).toHaveValue('12345');
    // The same number again would change nothing: the screen says so and does not send it
    await send();
    expect(await number()).toHaveFocus();
    expect(shown.at(-1)).toContainElement(screen.getByText(t.registro.igualErro));
    expect(await number()).toHaveAccessibleDescription(t.registro.igualErro);
    expect(calls('provider_occupations', 'update')).toHaveLength(0);

    await userEvent.clear(await number());
    expect(await number()).toHaveAccessibleDescription(t.registro.numeroErro);
    await userEvent.type(await number(), '54321');
    await send();
    expect(await screen.findByRole('heading', { name: t.registro.recebidoTitulo })).toHaveFocus();
    const [call] = calls('provider_occupations', 'update');
    expect(call.payload).toEqual({ registry_number: '54321', registry_uf: 'SP' });
    expect(call.filters).toEqual(expect.arrayContaining([['eq', 'provider_id', 'prov-1'], ['eq', 'occupation_slug', 'enfermeiro']]));

    occupations = [occupationRow('enfermeiro', { registry_number: '54321', registry_uf: 'SP', registry_status: 'informed' })];
    await userEvent.click(screen.getByRole('button', { name: t.registro.pronto }));
    expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
    expect(screen.queryByText(documentos.registroRecusado)).not.toBeInTheDocument();
  });

  it('says so when the team had already refused the number typed, and takes another one', async () => {
    let answer = 'rejected';
    fake.tables.provider_occupations = call => ok(call.op === 'update' ? { registry_status: answer } : occupations);
    renderPro('/pro/cadastro?parte=registro');
    await userEvent.clear(await number());
    await userEvent.type(await number(), '777');
    await send();
    await waitFor(async () => expect(await number()).toHaveAccessibleDescription(t.registro.jaRecusadoErro));
    expect(await number()).toHaveFocus();
    expect(await number()).toHaveValue('777');
    expect(screen.queryByText(t.registro.recebidoTitulo)).not.toBeInTheDocument();
    // The same answer would come again: it is not sent a second time
    await send();
    expect(calls('provider_occupations', 'update')).toHaveLength(1);

    answer = 'informed';
    await userEvent.type(await number(), '8');
    expect(await number()).toBeValid();
    await send();
    expect(await screen.findByRole('heading', { name: t.registro.recebidoTitulo })).toHaveFocus();
    expect(calls('provider_occupations', 'update').at(-1)?.payload).toEqual({ registry_number: '7778', registry_uf: 'SP' });
  });

  it('sends the number the team refused when it is of another state', async () => {
    let answer = 'rejected';
    fake.tables.provider_occupations = call => ok(call.op === 'update' ? { registry_status: answer } : occupations);
    renderPro('/pro/cadastro?parte=registro');
    await userEvent.clear(await number());
    await userEvent.type(await number(), '777');
    await send();
    await waitFor(async () => expect(await number()).toHaveAccessibleDescription(t.registro.jaRecusadoErro));
    answer = 'informed';
    await userEvent.click(screen.getByRole('button', { name: new RegExp(t.registro.estado) }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rio de Janeiro' }));
    await send();
    expect(await screen.findByRole('heading', { name: t.registro.recebidoTitulo })).toBeInTheDocument();
    expect(calls('provider_occupations', 'update').at(-1)?.payload).toEqual({ registry_number: '777', registry_uf: 'RJ' });
  });

  it.each([
    ['the network fails', offline],
    ['the correction reaches no row', { data: null, error: { code: 'PGRST116', message: 'The result contains 0 rows' } }],
  ])('keeps the number typed when %s', async (_, answer) => {
    fake.tables.provider_occupations = call => (call.op === 'update' ? answer : ok(occupations));
    renderPro('/pro/cadastro?parte=registro');
    await userEvent.clear(await number());
    await userEvent.type(await number(), '777');
    await send();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(await number()).toHaveValue('777');
  });

  it('without a refusal there is nothing to correct: the registration opens', async () => {
    occupations = [occupationRow('diarista')];
    visit('/pro/cadastro?parte=registro');
    expect(await screen.findByRole('region', { name: t.mudar })).toBeInTheDocument();
    await waitFor(() => expect(address()).toBe('/pro/cadastro'));
  });
});
