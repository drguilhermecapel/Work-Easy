import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, screen, waitFor } from '@testing-library/react';
import { quoteRow } from './quotesServer';
import {
  NEW, PHONE, PRICE, TENTAR, FALHOU, answer, boot, field, link, more, open, phone, reload, retype, settle, start, t, tap, visit, where, world, write, CLIENTS,
} from './quotesVisit';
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
const Y = '11 95555-1234';
const Y1 = '+5511955551234';

// The number and the link of a client never go with another name, and what was sent is never made twice.
describe('the client of a quote opened again', () => {
  it('saved quote, surname corrected and new number, saving fails, tried again from the list', async () => {
    world.server.quotes = [quoteRow({ status: 'sent' })];
    world.server.hold = c => c.op === 'update';
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Carlos Souza');
    await more();
    await retype(PHONE, Y);
    await tap('Salvar alterações');
    await answer(0, 'fail');
    world.server.hold = () => false;
    await tap(t.voltar);
    await tap(TENTAR);
    await screen.findByLabelText(t.oQue);
    expect(field(PHONE)).toHaveValue(Y);
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(Y1);
  });
  it('card of Carlos Dias, for Carlos Souza with his number, answer lost, page opened again, from the list', async () => {
    world.server.hold = c => c.op === 'insert';
    await visit('/pro/orcamentos?cliente=cli-1');
    await write('Carlos Souza', 'Faxina', '180');
    await more();
    await retype(PHONE, Y);
    await tap(t.enviar);
    await answer(0, 'lost');
    world.server.hold = () => false;
    window.history.pushState(null, '', '/pro/orcamentos');
    await reload();
    await tap('Abrir Faxina');
    await screen.findByLabelText(PRICE);
        await retype(PRICE, '200');
    await tap(t.enviar);
        expect(world.server.quotes[0].client_phone).toBe(Y1);
  });
  it('the same, without a number', async () => {
    world.server.hold = c => c.op === 'insert';
    await visit('/pro/orcamentos?cliente=cli-1');
    await write('Carlos Souza', 'Faxina', '180');
    await tap(t.enviar);
    await answer(0, 'lost');
    world.server.hold = () => false;
    window.history.pushState(null, '', '/pro/orcamentos');
    await reload();
    await tap('Abrir Faxina');
    await screen.findByLabelText(PRICE);
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
});

describe('another person whose name has the one of the client in it', () => {
  it('the card of Maria, for Ana Maria', async () => {
    world.clients = [...CLIENTS, { ...CLIENTS[0], id: 'cli-3', name: 'Maria', phone: '+5511966660000' }];
    await visit('/pro/orcamentos?cliente=cli-3');
    await write('Ana Maria', 'Faxina', '180');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
  it('a kept draft for Maria with number, "Novo orçamento", written for Ana Maria', async () => {
    await visit();
    await tap(NEW);
    await write('Maria', 'Faxina', '180');
    await more();
    await retype(PHONE, Y);
    await tap(t.voltar);
    await tap(NEW);
    await screen.findByLabelText(t.oQue);
    await write('Ana Maria', 'Pintura', '900');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
  it('sent to José, same form for Maria José', async () => {
    await visit();
    world.server.quotes = [];
    await tap(NEW);
    await write('José', 'Faxina', '180');
    await more();
    await retype(PHONE, Y);
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    await retype(t.cliente, 'Maria José');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
  it('saved José (link + phone) corrected to Maria José', async () => {
    world.server.quotes = [quoteRow({ client_name: 'José' })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Maria José');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
});

describe('a name with a space at the end, as the keyboards of the phones leave it', () => {
  it.each(['Ana', 'Ana '])('"%s" typed number, sent, then Bruno', async name => {
    await visit();
    await tap(NEW);
    await write(name, 'Faxina', '180');
    await more();
    await retype(PHONE, Y);
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    await retype(t.cliente, 'Bruno Lima');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
  it.each(['Carlos Souza', 'Carlos Souza '])('card of Carlos Dias for "%s", sent, price changed, sent', async name => {
    await visit('/pro/orcamentos?cliente=cli-1');
    await write(name, 'Faxina', '180');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    await retype(PRICE, '200');
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes[0].client_phone).toBe(null);
  });
});

it('from the card of Carlos Dias for Carlos Souza, answer lost, then written for Carlos Lima', async () => {
  world.server.hold = c => c.op === 'insert';
  await visit('/pro/orcamentos?cliente=cli-1');
  await write('Carlos Souza', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  world.server.hold = () => false;
  await retype(t.cliente, 'Carlos Lima');
  window.history.pushState(null, '', '/pro/orcamentos');
  await reload();
  await tap('Abrir Faxina');
  await screen.findByLabelText(PRICE);
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Lima', client_phone: null, provider_client_id: null });
});

it('a quote that never got there, with the page closed: the list tells it, and it is made once', async () => {
  world.server.hold = c => c.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'fail');
  world.server.hold = () => false;
  window.history.pushState(null, '', '/pro/orcamentos');
  await reload();
  expect(await screen.findByText(FALHOU('Faxina', 'Ana'))).toBeInTheDocument();
  await tap(TENTAR);
  await waitFor(() => expect(field(t.oQue)).toHaveValue('Faxina'));
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  await tap(t.voltar);
  await settle();
  expect(world.server.quotes).toHaveLength(1);
  expect(screen.queryByText(FALHOU('Faxina', 'Ana'))).not.toBeInTheDocument();
});

describe('sent, and the page opened again', () => {
  it('page closed with the insert on its way, list read first, Novo, Enviar', async () => {
    world.server.hold = c => c.op === 'insert';
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await waitFor(() => expect(world.server.waiting.length).toBe(1));
    cleanup();
    const send = world.server.waiting[0];
    window.history.pushState(null, '', '/pro/orcamentos');
    await boot();
    world.server.hold = () => false;
    await open();
    await screen.findByRole('button', { name: NEW });
    await settle();
    send('lost');
    // The next one is another quote, and the one that was sent is a tap away
    await tap(NEW);
    await screen.findByLabelText(t.oQue);
    expect(field(t.oQue)).toHaveValue('');
    await tap(TENTAR);
    await waitFor(() => expect(field(t.oQue)).toHaveValue('Faxina'));
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes).toHaveLength(1);
  });
  it('answer lost, opened again, the list fails, Novo, then list arrives, Enviar', async () => {
    world.server.hold = c => c.op === 'insert';
    await visit();
    await tap(NEW);
    await write('Ana', 'Faxina', '180');
    await tap(t.enviar);
    await answer(0, 'lost');
    window.history.pushState(null, '', '/pro/orcamentos');
    world.server.waiting = [];
    world.server.hold = c => c.op === 'select';
    await reload();
    await answer(0, 'fail');
    world.server.hold = () => false;
    await tap(NEW);
    await settle();
    if (!screen.queryByLabelText(t.oQue)) await tap('Tentar de novo');
    await screen.findByLabelText(t.oQue);
    expect(field(t.oQue)).toHaveValue('');
    await tap(t.voltar);
    await tap('Abrir Faxina');
    await screen.findByLabelText(t.oQue);
    await tap(t.enviar);
    await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes).toHaveLength(1);
  });
});

describe('E addresses', () => {
  it('reload at #novo-id with a draft, sends once', async () => {
    await visit(); await tap(NEW); await write('Ana', 'Faxina', '180');
    const at = where(); await reload();
    await screen.findByLabelText(t.oQue);
    expect(where()).toBe(at); expect(field(t.oQue)).toHaveValue('Faxina');
    await tap(t.enviar); await screen.findByRole('link', { name: t.abrir });
    expect(world.server.quotes).toHaveLength(1);
    await reload(); await screen.findByLabelText(t.oQue);
    expect(where()).toBe(at); expect(field(t.oQue)).toHaveValue('Faxina');
  });
  it('reload with no draft: one redirect, then Back leaves to the list', async () => {
    await visit(); await tap(NEW); await screen.findByLabelText(t.oQue);
    const replace = vi.spyOn(window.history, 'replaceState');
    await reload(); await screen.findByLabelText(t.oQue); await settle(200);
    expect(replace.mock.calls.length).toBeLessThan(5);
    await tap(t.voltar); await settle();
    expect(where()).toBe('/pro/orcamentos');
    await phone('forward');
    expect(await screen.findByLabelText(t.oQue)).toBeInTheDocument();
  });
  it('storage blocked, #novo-<old>', async () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
    try {
      const replace = vi.spyOn(window.history, 'replaceState');
      await visit('/pro/orcamentos#novo-old'); await screen.findByLabelText(t.oQue); await settle(200);
      expect(replace.mock.calls.length).toBeLessThan(6);
    } finally { Object.defineProperty(window, 'localStorage', real); }
  });
  it('card, menu, novo, Back Back Forward', async () => {
    await visit('/pro/orcamentos?cliente=cli-1'); await write('Carlos Dias', 'Faxina', '180');
    await link('menu'); await tap(NEW); await screen.findByLabelText(t.oQue);
    expect(field(t.oQue)).toHaveValue('Faxina');
    const b = where();
    await phone('back'); await phone('back');
    await phone('forward'); await phone('forward');
    expect(where()).toBe(b); expect(field(t.oQue)).toHaveValue('Faxina');
  });
});

it('says that the number of the card does not go when the name becomes another person, until one is written', async () => {
  await visit('/pro/orcamentos?cliente=cli-1');
  await retype(t.cliente, 'Bruno Lima');
  expect(screen.getByLabelText(t.cliente)).toHaveAccessibleDescription(t.semCelular('Carlos Dias'));
  await more();
  await retype(PHONE, Y);
  expect(screen.queryByText(t.semCelular('Carlos Dias'))).not.toBeInTheDocument();
  await retype(t.cliente, 'Carlos Dias');
  expect(screen.queryByText(t.semCelular('Carlos Dias'))).not.toBeInTheDocument();
});
