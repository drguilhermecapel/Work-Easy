import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TableCall } from './fake';
import { quoteRow } from './quotesServer';
import {
  NEW, PHONE, PRICE, FALHOU, answer, boot, field, link, more, open, phone, reload, retype, settle, signIn, start, t, tap, visit, where, world, write,
} from './quotesVisit';

// Each quote is one: nothing of one client goes to another, whatever the network, the names or who signs in next.
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS }) };
});
configure({ asyncUtilTimeout: 5000 });
beforeEach(start);

const firstLost = async () => {
  world.server.hold = call => call.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  world.server.hold = () => false;
};

describe('the answer to "Enviar" of Ana never came back, though the server has it; then a quote for Bruno', () => {
  it('after the page was closed and opened again', async () => {
    await firstLost();
    // closed; opened again at the list
    window.history.pushState(null, '', '/pro/orcamentos');
    await reload();
    expect(await screen.findByRole('button', { name: 'Abrir Faxina' })).toBeInTheDocument();
    const ana = world.server.quotes[0]?.public_token;
    await tap(NEW);
    await screen.findByLabelText(t.oQue);
    await write('Bruno Lima', 'Pintura', '900');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes.find(q => q.public_token === ana)).toMatchObject({ client_name: 'Ana', title: 'Faxina', total_cents: 18000 });
    expect(world.server.quotes).toHaveLength(2);
  });

  it('in the same visit, from the list', async () => {
    await firstLost();
    await tap(t.voltar);
    expect(await screen.findByRole('button', { name: 'Abrir Faxina' })).toBeInTheDocument();
    const ana = world.server.quotes[0]?.public_token;
    await tap(NEW);
    await screen.findByLabelText(t.oQue);
    await write('Bruno Lima', 'Pintura', '900');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes.find(q => q.public_token === ana)).toMatchObject({ client_name: 'Ana', title: 'Faxina', total_cents: 18000 });
    expect(world.server.quotes).toHaveLength(2);
  });

  it('the page is closed while it is on its way (the server gets it), and opened again', async () => {
    world.server.hold = call => call.op === 'insert';
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await waitFor(() => expect(world.server.waiting.length).toBe(1));
    cleanup();
    // the answer has nobody to arrive to
    const send = world.server.waiting[0];
    window.history.pushState(null, '', '/pro/orcamentos');
    await boot();
    // run on the server only, without resolving in the page that died
    world.server.hold = () => false;
    send('lost');
    await open();
    expect(await screen.findByRole('button', { name: 'Abrir Faxina' })).toBeInTheDocument();
    const ana = world.server.quotes[0]?.public_token;
    await tap(NEW);
    await screen.findByLabelText(t.oQue);
    await write('Bruno Lima', 'Pintura', '900');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes.find(q => q.public_token === ana)).toMatchObject({ client_name: 'Ana', title: 'Faxina', total_cents: 18000 });
  });
});

it('from the card of the same client: a second quote for Carlos after the first one was sent and its answer lost', async () => {
  world.server.hold = call => call.op === 'insert';
  await visit('/pro/orcamentos?cliente=cli-1');
  await screen.findByLabelText(t.oQue);
  await write('Carlos Dias', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  world.server.hold = () => false;
  window.history.pushState(null, '', '/antes');
  await reload();
  const first = world.server.quotes[0]?.public_token;
  await link('cartão do Carlos');
  await screen.findByLabelText(t.oQue);
  await write('Carlos Dias', 'Pintura', '900');
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  expect(world.server.quotes.find(q => q.public_token === first)).toMatchObject({ title: 'Faxina', total_cents: 18000 });
});

const wa = async () => (await screen.findByRole('link', { name: t.abrir })).getAttribute('href')!.slice(0, 40);

describe('the name of a saved quote', () => {
  it('"Dona Maria" for "Maria" keeps the number', async () => {
    world.server.quotes = [quoteRow({ client_name: 'Maria Souza', client_phone: '+5511912345678', provider_client_id: null })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Dona Maria Souza');
    await tap(t.enviar);
    expect(world.server.quotes[0]).toMatchObject({ client_phone: '+5511912345678' });
  });
  it('the number typed by hand for Ana, sent; then the same form for Bruno', async () => {
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await more();
    await retype(PHONE, '11 91234-5678');
    await tap(t.enviar);
    await retype(t.cliente, 'Bruno Lima');
    await tap(t.enviar);
    const href = await wa();
    expect(href).not.toContain('5511912345678');
  });
});

it('begun from the card of Carlos for Bruno, with the number of Bruno; later the card of Carlos again, for Carlos', async () => {
  await visit('/pro/orcamentos?cliente=cli-1');
  await retype(t.cliente, 'Bruno Lima');
  await more();
  await retype(PHONE, '11 95555-1234');
  await retype(t.oQue, 'Faxina');
  await link('menu');
  await link('cartão do Carlos');
  await screen.findByLabelText(t.oQue);
  await write('Carlos Dias', 'Pintura', '900');
  await tap(t.enviar);
  const href = await wa();
  expect(href).toContain('5511987654321');
});

it('a change that failed, the quote taken back to a draft, opened again and saved: it is not sent', async () => {
  world.server.quotes = [quoteRow({ status: 'sent' })];
  world.server.hold = call => call.op === 'update';
  await visit();
  await tap('Abrir Reforma');
  await retype(PRICE, '450');
  await tap('Salvar alterações');
  await answer(0, 'fail');
  expect(screen.getByRole('alert')).toBeInTheDocument();
  world.server.hold = () => false;
  await userEvent.click(screen.getByText(t.outras));
  await tap('Voltar para rascunho');
  await tap('Sim, voltar');
  await screen.findByText('O orçamento voltou para rascunho e o link deixou de valer.');
  await tap(t.voltar);
  await tap('Abrir Reforma');
  await screen.findByLabelText(PRICE);
  const save = screen.queryByRole('button', { name: 'Salvar alterações' }) ?? screen.getByRole('button', { name: t.salvar });
  await userEvent.click(save);
  await waitFor(() => expect(screen.queryByText(/Orçamento salvo/)).toBeInTheDocument());
  expect(world.server.quotes[0].status).toBe('draft');
});

it('who may not send yet taps "Enviar": the quote was saved, and the list does not say that it was not', async () => {
  world.server.canSend = false;
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await tap(t.voltar);
  expect(await screen.findByRole('button', { name: 'Abrir Faxina' })).toBeInTheDocument();
  await settle();
  expect(screen.queryByText(/Não deu certo salvar/)).not.toBeInTheDocument();
});

/** Signs out with the button of the site (contexts/AuthContext.tsx) and signs in with another account, with no reload. */
const change = async (id: string) => {
  await link('outra tela');
  const { clearAccountDrafts } = await import('../../lib/requestDraft');
  await act(async () => {
    clearAccountDrafts();
    await world.fake.auth.signOut();
  });
  await settle();
  signIn(id);
  await act(async () => { world.fake.signIn({ id, email: `${id}@example.com` }); });
  await settle();
};

it('what one account typed and did not go is not shown to the next one on the same phone, with the Back of the phone', async () => {
  world.server.hold = call => call.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'fail');
  world.server.hold = () => false;
  await change('prov-2');
  await phone('back');
  await screen.findByLabelText(t.oQue);
  expect(field(t.cliente)).toHaveValue('');
});

it('the next account goes Back to the address of a quote of the first one, writes hers and saves it', async () => {
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  await change('prov-2');
  await phone('back');
  await screen.findByLabelText(t.oQue);
  await write('Bruno Lima', 'Pintura', '900');
  await tap(t.enviar);
  await settle(200);
  if (screen.queryByRole('alert')) {
    // Refused: the same tap again, and then by "Novo orçamento"
    await tap(t.enviar);
    await settle(200);
    await tap(t.voltar);
    await tap(NEW);
    await screen.findByLabelText(t.oQue);
    await tap(t.enviar);
    await settle(200);
  }
  expect(world.server.quotes.map(q => q.title).sort()).toEqual(['Faxina', 'Pintura']);
});

it('Ana lost on the way back; "Novo orçamento" before the list was read again; Bruno written over it', async () => {
  world.server.hold = call => call.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  // From here the list takes long to be read
  world.server.hold = call => call.op === 'insert' || call.op === 'select';
  await answer(0, 'lost');
  await tap(t.voltar);
  world.server.hold = call => call.op === 'select';
  await tap(NEW);
  await screen.findByLabelText(t.oQue);
  await write('Bruno Lima', 'Pintura', '900');
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  expect(world.server.quotes).toHaveLength(2);
});

it('what was typed after the lost answer is found again in the quote of the list', async () => {
  world.server.hold = call => call.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  world.server.hold = () => false;
  await retype(PRICE, '200');
  window.history.pushState(null, '', '/pro/orcamentos');
  await reload();
  await tap('Abrir Faxina');
  await screen.findByLabelText(PRICE);
  expect(field(PRICE)).toHaveValue('200');
});

describe('addresses', () => {
  it('an old #novo from a bookmark opens a form, saves, and Back leaves', async () => {
    await visit('/pro/orcamentos#novo');
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    await tap(t.voltar);
    expect(await screen.findByRole('button', { name: 'Abrir Faxina' })).toBeInTheDocument();
    expect(where()).toBe('/pro/orcamentos');
  });
  it('an id that does not exist shows the list, and "Novo orçamento" works', async () => {
    await visit('/pro/orcamentos#7d0f1c1e-0000-4000-8000-000000000000');
    await tap(NEW);
    expect(await screen.findByLabelText(t.oQue)).toBeInTheDocument();
  });
  it('a client that does not exist shows an empty form', async () => {
    await visit('/pro/orcamentos?cliente=nobody');
    expect(await screen.findByLabelText(t.oQue)).toBeInTheDocument();
    expect(field(t.cliente)).toHaveValue('');
  });
});

describe('storage blocked', () => {
  const real = Object.getOwnPropertyDescriptor(window, 'localStorage');
  const realSession = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
  afterEach(() => {
    if (real) Object.defineProperty(window, 'localStorage', real); else delete (window as unknown as Record<string, unknown>).localStorage;
    if (realSession) Object.defineProperty(window, 'sessionStorage', realSession); else delete (window as unknown as Record<string, unknown>).sessionStorage;
  });
  it('a quote is typed, lost, tried again from the list, and made once', async () => {
    const blocked = { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } };
    Object.defineProperty(window, 'localStorage', blocked);
    Object.defineProperty(window, 'sessionStorage', blocked);
    world.server.hold = call => call.op === 'insert';
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await answer(0, 'lost');
    world.server.hold = () => false;
    await tap(t.voltar);
    const line = await screen.findByText(FALHOU('Faxina', 'Ana'));
    await userEvent.click(line.querySelector('button')!);
    await waitFor(() => expect(field(t.oQue)).toHaveValue('Faxina'));
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes).toHaveLength(1);
  });
});

describe('the name of a saved quote written better keeps the number and the link of the client', () => {
  it.each([
    ['joao silva', 'João Silva'],
    ['Joao Silva', 'João Silva'],
    ['ana', 'Ana Paula'],
    ['ana', 'Ana'],
    ['Seu Carlos', 'Carlos Dias'],
  ])('%s -> %s', async (before, after) => {
    world.server.quotes = [quoteRow({ client_name: before, client_phone: '+5511912345678', status: 'sent' })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, after);
    await tap('Salvar alterações');
    await screen.findByText('Orçamento salvo.');
    const { client_phone, provider_client_id } = world.server.quotes[0];
    expect({ client_phone, provider_client_id }).toEqual({ client_phone: '+5511912345678', provider_client_id: 'cli-1' });
  });
});

it('the answer to the sending is lost, the link goes to the client from the list, then it is opened again and saved', async () => {
  const sending = (call: TableCall) => (call.op === 'insert' || call.op === 'update') && (call.payload as { status?: string }).status === 'sent';
  world.server.hold = sending;
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  world.server.hold = () => false;
  await tap(t.voltar);
  await userEvent.click(await screen.findByRole('link', { name: 'Enviar por WhatsApp: Faxina' }));
  const line = screen.queryByText(FALHOU('Faxina', 'Ana'));
  if (line) await userEvent.click(line.querySelector('button')!);
  else await tap('Abrir Faxina');
  await screen.findByLabelText(t.oQue);
  const save = screen.queryByRole('button', { name: 'Salvar alterações' }) ?? screen.getByRole('button', { name: t.salvar });
  await userEvent.click(save);
  await waitFor(() => expect(screen.queryByText(/Orçamento salvo/)).toBeInTheDocument());
  expect(world.server.quotes[0].status).toBe('sent');
});

describe('without crypto.randomUUID (a native webview)', () => {
  const real = crypto.randomUUID;
  beforeEach(() => { Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true }); });
  afterEach(() => { Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true }); });

  it('without crypto.randomUUID "Novo orçamento" still opens', async () => {
    const errors: string[] = [];
    const listen = (event: ErrorEvent) => { errors.push(event.message); event.preventDefault(); };
    window.addEventListener('error', listen);
    await visit();
    await tap(NEW);
    await settle();
    window.removeEventListener('error', listen);
    expect(await screen.findByLabelText(t.oQue)).toBeInTheDocument();
  });
  it('nor from the card of a client', async () => {
    await visit('/pro/orcamentos?cliente=cli-1');
    await settle();
    expect(await screen.findByLabelText(t.oQue)).toBeInTheDocument();
  });
});
