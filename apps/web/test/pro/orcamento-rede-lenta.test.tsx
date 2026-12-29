import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { simples } from '../../copy/trabalho/simples';
import { setDeviceChoice } from '../../lib/uiMode';
import { baseTables, ok, providerRow, signInProvider, type ProFake } from './fake';
import { QuotesServer, quoteRow, type How } from './quotesServer';

// On a slow network an answer comes late, is lost after the server did what was asked, or the call never gets there,
// and the person goes on meanwhile. Whatever the order: one quote for each one written, none lost, none mixed with
// another, and the client keeps a link that opens.

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS }) };
});
configure({ asyncUtilTimeout: 5000 });

const t = simples.orcamento;
const NEW = 'Novo orçamento';
const PRICE = 'Quanto custa (R$)';
const PHONE = 'Celular do cliente (opcional)';
const CLIENTS = [
  { id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' },
  { id: 'cli-2', client_id: null, name: 'Daniel', phone: '+5511977770000', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' },
];

let server: QuotesServer;
let fake: ProFake;
const boot = async () => {
  fake = (await import('../../lib/supabase')).supabase as unknown as ProFake;
  const { latest, onTheirWay } = await import('../../services/quoteDrafts');
  onTheirWay.clear();
  latest.clear();
  fake.reset();
  signInProvider(fake);
  fake.tables = { ...baseTables({ provider: providerRow() }), provider_clients: () => ok(CLIENTS), quotes: server.handler };
  fake.rpcs.resend_quote = server.resend;
};
const open = async () => {
  const { AuthProvider } = await import('../../contexts/AuthContext');
  const { proRoutes } = await import('../../pages/pro/routes');
  render(
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            {proRoutes}
            <Route path="*" element={<p>outra coisa</p>} />
          </Routes>
        </Suspense>
        <Link to="/outra">outra tela</Link>
        <Link to="/pro/orcamentos">menu</Link>
        <Link to="/pro/orcamentos?cliente=cli-1">cartão do Carlos</Link>
        <Link to="/pro/orcamentos?cliente=cli-2">cartão do Daniel</Link>
      </BrowserRouter>
    </AuthProvider>,
  );
};
const visit = async (path = '/pro/orcamentos') => {
  window.history.replaceState(null, '', '/antes');
  window.history.pushState(null, '', path);
  await open();
};
/** The page is opened again: nothing of the memory stays; the address and what was typed do. */
const reload = async () => {
  cleanup();
  vi.resetModules();
  await boot();
  await open();
};
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
const answer = async (which: number, how?: How) => {
  await waitFor(() => expect(server.waiting.length).toBeGreaterThan(which));
  server.waiting[which](how);
  await settle();
};
const tap = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const link = async (name: string) => userEvent.click(await screen.findByRole('link', { name }));
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const retype = async (label: string, text: string) => {
  await userEvent.clear(await screen.findByLabelText(label));
  if (text) await userEvent.type(field(label), text);
};
const write = async (name: string, what: string, price: string) => {
  await retype(t.cliente, name);
  await userEvent.type(field(t.oQue), what);
  await userEvent.type(field(PRICE), price);
};
const phoneBack = async () => {
  const gone = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => {
    window.history.back();
    await gone;
  });
};
const only = (values: object) => expect(server.quotes).toEqual([expect.objectContaining(values)]);
const holdInserts = () => { server.hold = call => call.op === 'insert'; };

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  server = new QuotesServer();
  await boot();
  vi.spyOn(window, 'open').mockReturnValue(null);
});

describe('two quotes, one after the other', () => {
  const orders: Array<[string, Array<[number, How]>]> = (['ok', 'fail'] as const).flatMap(ana => (['ok', 'fail'] as const).flatMap(bruno => [
    [`Ana ${ana}, then Bruno ${bruno}`, [[0, ana], [1, bruno]]] as [string, Array<[number, How]>],
    [`Bruno ${bruno}, then Ana ${ana}`, [[1, bruno], [0, ana]]] as [string, Array<[number, How]>],
  ]));
  it.each(orders)('%s: each one is on the server, or said in the list to be tried again', async (_order, answers) => {
    holdInserts();
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.salvar);
    await tap(t.voltar);
    expect(await screen.findByText(t.salvando('Faxina', 'Ana'))).toBeInTheDocument();
    await tap(NEW);
    // The next one begins empty, and the first one is still told above it
    expect(await screen.findByLabelText(t.oQue)).toHaveValue('');
    expect(screen.getByText(t.salvando('Faxina', 'Ana'))).toBeInTheDocument();
    await write('Bruno', 'Pintura', '900');
    await tap(t.salvar);
    await tap(t.voltar);
    for (const [which, how] of answers) await answer(which, how);
    server.hold = () => false;
    const saved = server.quotes.map(quote => quote.title);
    for (const [title, name] of [['Faxina', 'Ana'], ['Pintura', 'Bruno']]) {
      if (saved.includes(title)) {
        expect(await screen.findByRole('button', { name: `Abrir ${title}` })).toBeInTheDocument();
        continue;
      }
      const line = await screen.findByText(t.falhou(title, name));
      await userEvent.click(line.querySelector('button')!);
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(field(t.oQue)).toHaveValue(title);
      await tap(t.salvar);
      await screen.findByText(t.salvo);
      await tap(t.voltar);
    }
    expect(server.quotes.map(quote => [quote.client_name, quote.title, quote.total_cents]).sort()).toEqual([['Ana', 'Faxina', 18000], ['Bruno', 'Pintura', 90000]]);
    expect(screen.queryByText(/Não deu certo salvar/)).not.toBeInTheDocument();
  });

  it('typed and not saved: each one comes back, and none takes the place of the other', async () => {
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await link('cartão do Carlos');
    await waitFor(() => expect(field(t.cliente)).toHaveValue('Carlos Dias'));
    await userEvent.type(field(t.oQue), 'Pintura');
    await link('menu');
    await tap(NEW);
    expect(field(t.oQue)).toHaveValue('Pintura');
    await tap(t.doZero);
    await waitFor(() => expect(field(t.oQue)).toHaveValue(''));
    await tap(t.voltar);
    await tap(NEW);
    expect(field(t.oQue)).toHaveValue('Faxina');
    expect(field(t.cliente)).toHaveValue('Ana');
  });
});

describe('an answer that is lost after the server saved it', () => {
  it('the same button makes no second quote, and sends what changed meanwhile', async () => {
    holdInserts();
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await answer(0, 'lost');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    only({ status: 'sent', total_cents: 18000 });
    server.hold = () => false;
    await retype(PRICE, '200');
    await tap(t.enviar);
    expect(decodeURIComponent((await screen.findByRole('link', { name: t.abrir })).getAttribute('href')!)).toContain('200,00');
    only({ status: 'sent', total_cents: 20000 });
  });

  it('nor who opens the page again before it', async () => {
    holdInserts();
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await answer(0, 'lost');
    server.hold = () => false;
    await reload();
    expect(await screen.findByLabelText(t.oQue)).toHaveValue('Faxina');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    only({ status: 'sent', title: 'Faxina' });
  });

  it('who left, and comes back after it, finds the quote and not an empty form', async () => {
    holdInserts();
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.salvar);
    await link('outra tela');
    await answer(0);
    await phoneBack();
    expect(await screen.findByRole('heading', { name: 'Orçamento' })).toBeInTheDocument();
    expect(field(t.oQue)).toHaveValue('Faxina');
  });
});

describe('a quote the client already has', () => {
  const change = async (label: string, text: string) => {
    await visit();
    await tap('Abrir Reforma');
    if (!screen.queryByLabelText(label)?.checkVisibility?.()) await userEvent.click(screen.getByText('Mais opções'));
    await retype(label, text);
    await tap('Salvar alterações');
  };
  beforeEach(() => { server.quotes = [quoteRow({ status: 'sent' })]; });

  it.each([true, false])('keeps its link while only the phone is corrected (may still send: %s)', async canSend => {
    server.canSend = canSend;
    const statuses: unknown[] = [];
    server.hold = call => {
      if (call.op === 'update') statuses.push((call.payload as { status: string }).status);
      return false;
    };
    await change(PHONE, '11 91234-5678');
    expect(await screen.findByText('Orçamento salvo.')).toBeInTheDocument();
    expect(statuses).toEqual(['sent']);
    only({ status: 'sent', client_phone: '+5511912345678', public_token: 'token-9' });
  });

  it('opened again from the list while its new price is on its way, shows the new price', async () => {
    server.hold = call => call.op === 'update';
    await change(PRICE, '450');
    await tap(t.voltar);
    await tap('Abrir Reforma');
    expect(field(PRICE)).toHaveValue('450');
    expect(field(PRICE)).toBeDisabled();
    for (const step of [0, 1]) await answer(step);
    expect(field(PRICE)).toHaveValue('450');
    only({ status: 'sent', total_cents: 45000 });
    await tap(t.voltar);
    expect(await screen.findByText(/450,00/)).toBeInTheDocument();
    expect(screen.getByText('Enviado')).toBeInTheDocument();
  });

  it('is not changed when the client accepts it meanwhile, and the person finds out', async () => {
    await visit();
    await tap('Abrir Reforma');
    server.quotes = [quoteRow({ status: 'accepted', updated_at: '2030-02-01T12:30:00Z' })];
    await retype(PRICE, '450');
    await tap('Salvar alterações');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    only({ status: 'accepted', total_cents: 30000 });
    await tap(t.voltar);
    expect(await screen.findByText('Aceito pelo cliente')).toBeInTheDocument();
    expect(screen.queryByText(/Não deu certo salvar/)).not.toBeInTheDocument();
  });

  it.each(['nova', 'antiga'] as const)('past its validity asks for another day before anything (screens "%s")', async choice => {
    setDeviceChoice(choice);
    server.quotes = [quoteRow({ status: 'sent', valid_until: '2020-01-01' })];
    await visit();
    await tap('Abrir Reforma');
    expect(field('Válido até (opcional)')).toBeVisible();
    await tap('Salvar alterações');
    expect(await screen.findByRole('alert')).toHaveTextContent(t.vencido);
    only({ status: 'sent', valid_until: '2020-01-01' });
    setDeviceChoice(null);
  });
});

it('the link beside "Orçamento pronto" never carries the price of an item that was taken out', async () => {
  server.quotes = [quoteRow({ total_cents: 40000, items: [{ description: 'Mão de obra', quantity: 1, unit_price_cents: 30000 }, { description: 'Material', quantity: 1, unit_price_cents: 10000 }] })];
  await visit();
  await tap('Abrir Reforma');
  await tap(t.enviar);
  expect(await screen.findByRole('link', { name: t.abrir })).toBeInTheDocument();
  await tap('Remover item 2');
  expect(screen.queryByRole('link', { name: t.abrir })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: t.enviar })).toBeEnabled();
});

describe('the link and the number of a client go with the name', () => {
  const service = async () => {
    await userEvent.type(field(t.oQue), 'Faxina');
    await userEvent.type(field(PRICE), '180');
  };
  const saved = async () => {
    await tap(t.salvar);
    await screen.findByText(t.salvo);
    const { client_name, client_phone, provider_client_id } = server.quotes[0];
    return [client_name, client_phone, provider_client_id];
  };
  const more = async () => userEvent.click(await screen.findByText('Mais opções'));
  const pick = (id: string) => userEvent.selectOptions(field('Cliente cadastrado'), id);

  it('"Daniela" is not "Daniel"', async () => {
    await visit('/pro/orcamentos?cliente=cli-2');
    await retype(t.cliente, 'Daniela');
    await service();
    expect(await saved()).toEqual(['Daniela', null, null]);
  });

  it('a number typed by hand stays, before or after the name', async () => {
    await visit('/pro/orcamentos?cliente=cli-2');
    await screen.findByLabelText(t.cliente);
    await more();
    await retype(PHONE, '11 95555-1234');
    await retype(t.cliente, 'Daniela');
    await service();
    expect(await saved()).toEqual(['Daniela', '+5511955551234', null]);
  });

  it('"Outro (digitar)" leaves nothing of who had been picked', async () => {
    await visit();
    await tap(NEW);
    await more();
    await pick('cli-1');
    expect([field(t.cliente).value, field(PHONE).value]).toEqual(['Carlos Dias', '(11) 98765-4321']);
    await pick('');
    await retype(t.cliente, 'Bruno Lima');
    await service();
    expect(await saved()).toEqual(['Bruno Lima', null, null]);
  });

  it('a number typed for one client does not go with the next, under "Novo orçamento"', async () => {
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await more();
    await retype(PHONE, '11 91234-5678');
    await tap(t.voltar);
    await tap(NEW);
    expect(field(PHONE)).toHaveValue('11 91234-5678');
    await retype(t.cliente, 'Bruno Lima');
    expect(await saved()).toEqual(['Bruno Lima', null, null]);
  });

  it('a saved quote given to somebody else opens WhatsApp without the number of the first', async () => {
    server.quotes = [quoteRow()];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Bruno Lima');
    await tap(t.enviar);
    expect((await screen.findByRole('link', { name: t.abrir })).getAttribute('href')).toMatch(/wa\.me\/\?/);
    only({ client_name: 'Bruno Lima', client_phone: null, provider_client_id: null });
  });
});
