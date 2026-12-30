import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clientes as t } from '../../copy/trabalho/clientes';
import { simples } from '../../copy/trabalho/simples';
import { expectAccessibleScreen } from '../a11y/contract';
import { blobHead, blobText, captureDownloads } from './download';
import { baseTables, isEq, ok, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

// "Clientes": who the person works for, and the form alone while it is open.

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { phoneBack, renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

const CPF = '52998224725';
const CNPJ = '11222333000181';
let clients: Array<Record<string, unknown>>;

const client = (overrides: Record<string, unknown> = {}) => ({
  id: 'cli-1',
  client_id: null,
  name: 'Carlos Dias',
  phone: '+5511987654321',
  email: null,
  notes: null,
  origin: 'own',
  created_at: '2026-10-01T12:00:00Z',
  cpf_cnpj: null,
  ...overrides,
});

const saved = (op: 'insert' | 'update') => fake.tableCalls.filter(call => call.table === 'provider_clients' && call.op === op).map(call => call.payload);
const cardOf = async (name: string) => (await screen.findByRole('heading', { name })).closest('li') as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  clients = [];
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    provider_clients: (call: TableCall) => {
      if (call.op === 'insert') {
        const row = client({ id: `cli-${clients.length + 1}`, ...(call.payload as object) });
        clients = [...clients, row];
        return ok(row);
      }
      if (call.op === 'update') {
        clients = clients.map(item => (isEq(call, 'id', item.id) ? { ...item, ...(call.payload as object) } : item));
        return ok(clients.find(item => isEq(call, 'id', item.id)) ?? null);
      }
      if (call.op === 'delete') {
        clients = clients.filter(item => !isEq(call, 'id', item.id));
        return ok(null);
      }
      return ok(clients);
    },
  };
});

describe('/pro/clientes', () => {
  it('says who gets in the list by itself and puts the first client in with a name and a phone', async () => {
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    expect(await screen.findByRole('heading', { name: t.nenhum })).toBeInTheDocument();
    expect(screen.getByText(t.nenhumTexto)).toBeInTheDocument();
    // Nothing to search or to download yet
    expect(screen.queryByLabelText(t.procurar)).not.toBeInTheDocument();
    expect(screen.queryByText(simples.maisOpcoes)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.novo }));
    // The form is alone on the screen, ready for the name, and the rest is folded
    expect(await screen.findByLabelText(t.nome)).toHaveFocus();
    expect(screen.queryByRole('heading', { name: t.nenhum })).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.cpf)).not.toBeVisible();
    expectAccessibleScreen();
    await user.keyboard('  Carlos Dias ');
    await user.type(screen.getByLabelText(t.celular), '(11) 98765-4321');
    await user.click(screen.getByRole('button', { name: t.salvar }));

    const status = await screen.findByText(t.salvo('Carlos Dias'));
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveFocus();
    // The origin and the account belong to the server, and a CPF nobody wrote is not sent
    expect(saved('insert')).toEqual([{ id: expect.any(String), name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, provider_id: 'prov-1' }]);
    const card = await cardOf('Carlos Dias');
    expect(within(card).getByText('(11) 98765-4321')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: t.marcar })).toHaveAttribute('href', `/pro/agenda?cliente=${clients[0].id}`);
    expect(within(card).getByRole('link', { name: t.orcamento })).toHaveAttribute('href', `/pro/orcamentos?cliente=${clients[0].id}`);
    // No word of a form comes here
    expect(document.body.textContent).not.toMatch(/CRM|Exportar|Editar|Documento|dados fiscais/);
    expectAccessibleScreen();
  });

  it('returns to the list with the Back of the phone', async () => {
    clients = [client()];
    renderPro('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: t.mudarDe('Carlos Dias') }));
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Carlos Dias');
    phoneBack();
    expect(await screen.findByRole('heading', { name: 'Carlos Dias' })).toBeInTheDocument();
    expect(screen.queryByLabelText(t.nome)).not.toBeInTheDocument();
  });

  it('has in sight the e-mail and the notes of before, which would go with another name', async () => {
    const user = userEvent.setup();
    const first = renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.nome), 'Carlos');
    await user.click(screen.getByText(simples.maisOpcoes));
    await user.type(screen.getByLabelText(t.email), 'carlos@exemplo.invalid');
    first.unmount();

    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Carlos');
    expect(screen.getByLabelText(t.email)).toBeVisible();
    expect(screen.getByLabelText(t.email)).toHaveValue('carlos@exemplo.invalid');
  });

  it('keeps a new client half written for who leaves the page, never the CPF, and lets start again', async () => {
    const user = userEvent.setup();
    const first = renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.nome), 'Carlos Dias');
    expect(screen.queryByText(simples.orcamento.guardado)).not.toBeInTheDocument();
    await user.click(screen.getByText(simples.maisOpcoes));
    await user.type(screen.getByLabelText(t.cpf), CPF);
    first.unmount();
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/529/);

    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Carlos Dias');
    expect(screen.getByText(simples.orcamento.guardado)).toBeInTheDocument();
    expect(screen.getByLabelText(t.cpf)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: simples.orcamento.doZero }));
    expect(screen.getByLabelText(t.nome)).toHaveValue('');
    expect(screen.queryByText(simples.orcamento.guardado)).not.toBeInTheDocument();

    // Saved or given up, nothing of it is left for the next client
    await user.type(screen.getByLabelText(t.nome), 'Paula');
    await user.click(screen.getByRole('button', { name: t.cancelar }));
    await user.click(await screen.findByRole('button', { name: t.novo }));
    expect(await screen.findByLabelText(t.nome)).toHaveValue('');
    await user.type(screen.getByLabelText(t.nome), 'Bruno');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    await screen.findByText(t.salvo('Bruno'));
    await user.click(screen.getByRole('button', { name: t.novo }));
    expect(await screen.findByLabelText(t.nome)).toHaveValue('');
  });

  it('says what is missing under each field, goes to the first one and saves nothing', async () => {
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.celular), '123');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.salvar }));

    const name = screen.getByLabelText(t.nome);
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(t.faltaNome);
    expect(screen.getByLabelText(t.celular)).toHaveAccessibleDescription(t.celularErrado);
    expectAccessibleScreen();
    await user.type(name, 'Carlos');
    expect(screen.queryByText(t.faltaNome)).not.toBeInTheDocument();
    expect(clients).toEqual([]);
  });

  it('opens "Mais opções" when the mistake is in there', async () => {
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.nome), 'Carlos Dias');
    await user.click(screen.getByText(simples.maisOpcoes));
    await user.type(screen.getByLabelText(t.cpf), '529.982.247-26');
    await user.click(screen.getByText(simples.maisOpcoes));
    expect(screen.getByLabelText(t.cpf)).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: t.salvar }));
    const cpf = screen.getByLabelText(t.cpf);
    expect(cpf).toBeVisible();
    expect(cpf).toHaveFocus();
    expect(cpf).toHaveAccessibleDescription(`${t.cpfDica} ${t.cpfErrado}`);
    expect(clients).toEqual([]);

    // The numbers alone are enough: the field writes the dots, and the CNPJ of a company is also accepted
    await user.clear(cpf);
    await user.type(cpf, CPF);
    await user.tab();
    expect(cpf).toHaveValue('529.982.247-25');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    await screen.findByText(t.salvo('Carlos Dias'));
    expect(saved('insert')).toEqual([{ id: expect.any(String), name: 'Carlos Dias', phone: null, email: null, notes: null, cpf_cnpj: CPF, provider_id: 'prov-1' }]);
    // The number is only in the form, never in the list
    expect((await cardOf('Carlos Dias')).textContent).not.toMatch(/529|247-25/);
  });

  it('shows a refused e-mail under its field and keeps everything typed', async () => {
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.nome), 'Carlos Dias');
    await user.click(screen.getByText(simples.maisOpcoes));
    await user.type(screen.getByLabelText(t.email), 'carlos@');
    await user.type(screen.getByLabelText(t.anotacoes), 'Tem cachorro.');
    await user.click(screen.getByRole('button', { name: t.salvar }));

    const email = screen.getByLabelText(t.email);
    await waitFor(() => expect(email).toHaveAccessibleDescription(t.emailErrado));
    expect(email).toHaveFocus();
    expect(screen.getByLabelText(t.anotacoes)).toHaveValue('Tem cachorro.');
    expect(clients).toEqual([]);
    await user.type(email, 'exemplo.com');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    await screen.findByText(t.salvo('Carlos Dias'));
    expect(saved('insert')).toEqual([{ id: expect.any(String), name: 'Carlos Dias', phone: null, email: 'carlos@exemplo.com', notes: 'Tem cachorro.', provider_id: 'prov-1' }]);
  });

  it('keeps what was typed when the connection drops, and one quick double tap saves one client', async () => {
    const table = fake.tables.provider_clients;
    let fails = true;
    fake.tables.provider_clients = (call: TableCall) => {
      if (call.op === 'insert' && fails) throw new TypeError('Failed to fetch');
      return table(call);
    };
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.nome), 'Carlos Dias');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(t.nome)).toHaveValue('Carlos Dias');

    fails = false;
    await user.dblClick(screen.getByRole('button', { name: t.salvar }));
    await screen.findByText(t.salvo('Carlos Dias'));
    expect(clients).toHaveLength(1);
  });

  it('changes a client without touching a CPF that nobody changed', async () => {
    clients = [client({ cpf_cnpj: CPF, email: 'carlos@exemplo.com' })];
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.mudarDe('Carlos Dias') }));
    const phone = await screen.findByLabelText(t.celular);
    expect(phone).toHaveValue('(11) 98765-4321');
    expect(screen.getByLabelText(t.cpf)).toHaveValue('529.982.247-25');
    await user.clear(phone);
    await user.type(phone, '(11) 91234-5678');
    await user.click(screen.getByRole('button', { name: t.salvar }));

    expect(await screen.findByText(t.salvo('Carlos Dias'))).toHaveFocus();
    expect(saved('update')).toEqual([{ name: 'Carlos Dias', phone: '+5511912345678', email: 'carlos@exemplo.com', notes: null }]);
    expect(within(await cardOf('Carlos Dias')).getByText('(11) 91234-5678')).toBeInTheDocument();
  });

  it('does not let the person change the CPF of a client who has an account here', async () => {
    clients = [client({ client_id: 'conta-1', origin: 'platform' })];
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    const card = within(await cardOf('Carlos Dias'));
    expect(card.getByText(t.peloWorkEasy)).toBeInTheDocument();
    // The person cannot book for this one, but can send a quote
    expect(card.queryByRole('link', { name: t.marcar })).not.toBeInTheDocument();
    expect(card.getByRole('link', { name: t.orcamento })).toHaveAttribute('href', '/pro/orcamentos?cliente=cli-1');
    await user.click(screen.getByRole('button', { name: t.mudarDe('Carlos Dias') }));
    expect(await screen.findByText(t.cpfDele)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.cpf)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.cancelar }));
    expect(await cardOf('Carlos Dias')).toBeInTheDocument();
    expect(saved('update')).toEqual([]);
  });

  it('deletes only after asking, and says why a client with a job or a quote stays', async () => {
    clients = [client(), client({ id: 'cli-2', name: 'Marta Lima' }), client({ id: 'cli-3', name: 'Paulo Reis' })];
    fake.tables.bookings = () => ok([{ provider_client_id: 'cli-2' }]);
    fake.tables.quotes = () => ok([{ id: 'q-1', provider_client_id: 'cli-3', title: 'Pintura', status: 'draft', total_cents: 10000, items: [], created_at: '2026-10-02T00:00:00Z' }]);
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    for (const name of ['Marta Lima', 'Paulo Reis']) {
      await user.click(await screen.findByRole('button', { name: t.mudarDe(name) }));
      expect(await screen.findByText(t.naoApaga)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.apagar })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: t.cancelar }));
    }

    await user.click(await screen.findByRole('button', { name: t.mudarDe('Carlos Dias') }));
    await user.click(await screen.findByText(simples.maisOpcoes));
    await user.click(screen.getByRole('button', { name: t.apagar }));
    expect(screen.getByText(t.apagarPergunta)).toBeInTheDocument();
    expect(clients).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: t.apagarSim }));
    expect(await screen.findByText(t.apagado)).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'Carlos Dias' })).not.toBeInTheDocument();
    expect(clients.map(item => item.id)).toEqual(['cli-2', 'cli-3']);
  });

  it('says next to the button why the database did not delete', async () => {
    clients = [client()];
    const table = fake.tables.provider_clients;
    fake.tables.provider_clients = (call: TableCall) => (call.op === 'delete' ? ruleError('client_has_history') : table(call));
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.mudarDe('Carlos Dias') }));
    await user.click(await screen.findByText(simples.maisOpcoes));
    await user.click(screen.getByRole('button', { name: t.apagar }));
    await user.click(screen.getByRole('button', { name: t.apagarSim }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este cliente tem atendimentos ou orçamentos e não pode ser apagado da lista.');
    expect(clients).toHaveLength(1);
  });

  it('tells what was already agreed with each client, the newest first', async () => {
    clients = [client(), client({ id: 'cli-2', name: 'Marta Lima' })];
    const booking = (id: string, over: Record<string, unknown> = {}) => ({
      id, client_id: null, provider_client_id: 'cli-1', occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)', price_cents: 15000,
      status: 'completed', origin: 'own', platform_fee_cents: 0, notes: null, canceled_reason: null, created_at: '2030-01-01T12:00:00Z', ...over,
    });
    fake.tables.bookings = () => ok([booking('b-1'), ...Array.from({ length: 10 }, (_, i) => booking(`b-${i + 2}`, { period: `[2030-02-${10 + i}T12:00:00Z,2030-02-${10 + i}T16:00:00Z)` }))]);
    fake.tables.quotes = () => ok([{ id: 'q-1', provider_id: 'prov-1', provider_client_id: 'cli-1', client_name: 'Carlos Dias', client_phone: null, title: 'Pintura da sala', items: [], total_cents: 45000, valid_until: null, notes: null, status: 'accepted', public_token: 'tok', created_at: '2030-03-01T12:00:00Z', updated_at: '2030-03-01T12:00:00Z' }]);
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    const card = await cardOf('Carlos Dias');
    expect(within(card).getByText(/Pintura da sala/)).not.toBeVisible();
    await user.click(within(card).getByText(t.historico(12)));
    const lines = within(card).getAllByRole('listitem').map(item => item.textContent?.replace(/\s/g, ' '));
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe('01/03/2030: orçamento “Pintura da sala”, R$ 450,00. Aceito pelo cliente.');
    expect(lines[1]).toBe('19/02/2030: Diarista, R$ 150,00. Concluído.');
    expect(within(card).getByText(t.ultimos(10))).toBeVisible();
    expect(within(await cardOf('Marta Lima')).queryByText(/combinaram/)).not.toBeInTheDocument();
  });

  it('offers the search only for a long list, and shows again whoever was just saved', async () => {
    const names = ['Ana Souza', 'Bruno Melo', 'Carlos Dias', 'Dora Reis', 'Elisa Alves'];
    clients = names.map((name, i) => client({ id: `cli-${i}`, name, phone: `+551190000000${i}` }));
    const short = renderPro('/pro/clientes');
    await cardOf('Ana Souza');
    expect(screen.queryByLabelText(t.procurar)).not.toBeInTheDocument();
    short.unmount();

    clients = [...clients, client({ id: 'cli-9', name: 'Marta Lima', phone: '+5521999990000' })];
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.type(await screen.findByLabelText(t.procurar), '99999');
    expect(screen.getAllByRole('heading', { level: 2 }).map(item => item.textContent)).toEqual(['Marta Lima']);
    await user.clear(screen.getByLabelText(t.procurar));
    await user.type(screen.getByLabelText(t.procurar), 'zzz');
    expect(screen.getByText(t.ninguem)).toHaveAttribute('role', 'status');

    await user.click(screen.getByRole('button', { name: t.novo }));
    await user.type(await screen.findByLabelText(t.nome), 'Célia Prado');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    await screen.findByText(t.salvo('Célia Prado'));
    // In its place by the alphabet
    expect(screen.getAllByRole('heading', { level: 2 }).map(item => item.textContent)).toEqual(['Ana Souza', 'Bruno Melo', 'Carlos Dias', 'Célia Prado', 'Dora Reis', 'Elisa Alves', 'Marta Lima']);
  });

  it('downloads the contacts for Excel, without the notes and without the CPF, which also stays out of the console', async () => {
    const downloads = captureDownloads();
    const logged: unknown[][] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(method =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logged.push(args)),
    );
    clients = [
      client({ email: 'carlos@example.com', notes: 'segredo', cpf_cnpj: CPF }),
      client({ id: 'cli-2', name: 'Zuleica =1+1', phone: null, origin: 'platform', created_at: '2026-10-02T12:00:00Z', cpf_cnpj: CNPJ }),
    ];
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByText(simples.maisOpcoes));
    await user.click(screen.getByRole('button', { name: t.baixar }));
    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toMatch(/^clientes-workeasy-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(await blobHead(downloads[0].blob)).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blobText(downloads[0].blob)).toBe(
      'Nome;Celular;E-mail;Origem;Cadastrado em\r\n' +
        'Carlos Dias;(11) 98765-4321;carlos@example.com;Cliente próprio;01/10/2026\r\n' +
        'Zuleica =1+1;;;Veio pelo WorkEasy;02/10/2026\r\n',
    );
    spies.forEach(spy => spy.mockRestore());
    expect(JSON.stringify(logged)).not.toMatch(/52998224725|529\.982|11222333000181|11\.222\.333/);
  });

  it('replaces the CPF by the CNPJ of a company, and takes it off when the field is left empty', async () => {
    clients = [client({ cpf_cnpj: CPF })];
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    for (const [typed, kept] of [[CNPJ, CNPJ], ['', null]] as const) {
      await user.click(await screen.findByRole('button', { name: t.mudarDe('Carlos Dias') }));
      const field = await screen.findByLabelText(t.cpf);
      await user.clear(field);
      if (typed) await user.type(field, typed);
      await user.click(screen.getByRole('button', { name: t.salvar }));
      await screen.findByText(t.salvo('Carlos Dias'));
      expect(clients[0].cpf_cnpj).toBe(kept);
    }
  });

  it('says in words that the database refused the CPF', async () => {
    clients = [client()];
    fake.tables.provider_clients = (call: TableCall) => (call.op === 'update' ? ruleError('cpf_cnpj_invalid') : ok(clients));
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    await user.click(await screen.findByRole('button', { name: t.mudarDe('Carlos Dias') }));
    await user.click(await screen.findByText(simples.maisOpcoes));
    await user.type(screen.getByLabelText(t.cpf), CPF);
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('CPF ou CNPJ inválido. Confira os números.');
  });

  it('keeps the list when only what was agreed before cannot be read', async () => {
    clients = [client()];
    fake.tables.bookings = (call: TableCall) => (call.columns === 'provider_client_id' ? ok([]) : { data: null, error: { code: '42501', message: 'rls' } });
    renderPro('/pro/clientes');
    expect(within(await cardOf('Carlos Dias')).queryByText(/combinaram/)).not.toBeInTheDocument();
  });

  it('says the list could not be read and offers to try again', async () => {
    clients = [client()];
    const table = fake.tables.provider_clients;
    fake.tables.provider_clients = () => ({ data: null, error: { code: '08006', message: 'connection failure', details: null, hint: null } });
    const user = userEvent.setup();
    renderPro('/pro/clientes');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // An empty list would be a lie
    expect(screen.queryByText(t.nenhum)).not.toBeInTheDocument();
    fake.tables.provider_clients = table;
    await user.click(screen.getByRole('button', { name: /Tentar de novo/ }));
    expect(await cardOf('Carlos Dias')).toBeInTheDocument();
  });
});
