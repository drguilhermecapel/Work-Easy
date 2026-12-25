import { beforeEach, expect, it, vi } from 'vitest';
import { configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { quoteRow } from './quotesServer';
import {
  NEW, PHONE, PRICE, TENTAR, FALHOU, answer, field, more, reload, retype, settle, start, t, tap, visit, world, write, CLIENTS,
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

// What is written on a quote that was sent once stays as written, whatever the network does with it.
const list = () => window.history.pushState(null, '', '/pro/orcamentos');
const SOUZA = { ...CLIENTS[0], id: 'cli-9', name: 'Carlos Souza', phone: '+5511966660000' };
const ANA = { ...CLIENTS[0], id: 'cli-8', name: 'Ana Lima', phone: '+5511944440000' };

const picked = async (other: string, typed: string) => {
  world.clients = [...CLIENTS, SOUZA, ANA];
  world.server.quotes = [quoteRow({ status: 'draft' })];
  await visit();
  await tap('Abrir Reforma');
  await more();
  await userEvent.selectOptions(field('Cliente cadastrado'), other);
  await retype(t.cliente, typed);
  world.server.hold = c => c.op === 'update';
  await tap(t.enviar);
  await answer(0, 'fail');
  world.server.hold = () => false;
  await tap(t.voltar);
  await tap(TENTAR);
  await screen.findByLabelText(t.oQue);
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  return world.server.quotes[0];
};
it('another Carlos picked, name shortened, fails, tried again', async () => {
  expect(await picked('cli-9', 'Carlos')).toMatchObject({ client_phone: SOUZA.phone, provider_client_id: 'cli-9' });
});
it('Ana picked, name shortened, fails, tried again', async () => {
  expect(await picked('cli-8', 'Ana')).toMatchObject({ client_phone: ANA.phone, provider_client_id: 'cli-8' });
});
it('insert lost, opened from list, price changed, update fails, opened again', async () => {
  world.server.hold = c => c.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  await tap(t.voltar);
  await tap(TENTAR);
  await screen.findByLabelText(PRICE);
  world.server.hold = c => c.op === 'update';
  await retype(PRICE, '250');
  await tap(t.enviar);
  await answer(1, 'fail');
  world.server.hold = () => false;
  expect(field(PRICE)).toHaveValue('250');
  await tap(t.voltar);
  await tap(TENTAR);
  await screen.findByLabelText(PRICE);
  expect(field(PRICE)).toHaveValue('250');
});
it('same after a reload', async () => {
  world.server.hold = c => c.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, 'lost');
  list();
  await reload();
  await tap('Abrir Faxina');
  await screen.findByLabelText(PRICE);
  world.server.hold = c => c.op === 'update';
  await retype(PRICE, '250');
  await tap(t.enviar);
  await answer(1, 'fail');
  world.server.hold = () => false;
  await tap(t.voltar);
  await tap(TENTAR);
  await screen.findByLabelText(PRICE);
  await tap(t.enviar);
  await screen.findByRole('link', { name: t.abrir });
  expect(world.server.quotes[0].total_cents).toBe(25000);
});

const lost = async (how: 'lost' | 'fail' = 'lost') => {
  world.server.hold = c => c.op === 'insert';
  await visit();
  await tap(NEW);
  await write('Ana', 'Faxina', '180');
  await tap(t.enviar);
  await answer(0, how);
  world.server.hold = () => false;
};
const line = () => screen.queryByText(FALHOU('Faxina', 'Ana'));
it('invalid phone refused, back, Novo: blank, line; the line gives it back; sent once', async () => {
  await visit(); await tap(NEW); await write('Ana', 'Faxina', '180'); await more(); await retype(PHONE, '123');
  await tap(t.enviar); await settle();
  expect(world.server.quotes).toHaveLength(0);
  await tap(t.voltar);
  expect(await screen.findByText(FALHOU('Faxina', 'Ana'))).toBeInTheDocument();
  await tap(NEW); await screen.findByLabelText(t.oQue);
  expect(field(t.oQue)).toHaveValue(''); expect(line()).toBeInTheDocument();
  await write('Bruno', 'Pintura', '900'); await tap(t.enviar); await screen.findByRole('link', { name: t.abrir });
  await tap(TENTAR); await waitFor(() => expect(field(t.oQue)).toHaveValue('Faxina'));
  expect(field(PHONE)).toHaveValue('123');
  await retype(PHONE, Y); await tap(t.enviar); await screen.findByRole('link', { name: t.abrir });
  expect(world.server.quotes.map(q => [q.client_name, q.client_phone, q.title])).toEqual([['Ana', '+5511955551234', 'Faxina'], ['Bruno', null, 'Pintura']]);
  await tap(t.voltar); await settle(); expect(line()).toBeNull();
});
const Y = '11 95555-1234';
it('do zero from the line, then Bruno: two quotes at most, Ana kept', async () => {
  await lost(); list(); await reload();
  await tap('Abrir Faxina'); await screen.findByLabelText(t.oQue);
  await tap(t.doZero); await waitFor(() => expect(field(t.oQue)).toHaveValue(''));
  await write('Bruno', 'Pintura', '900'); await tap(t.enviar); await screen.findByRole('link', { name: t.abrir });
  await tap(t.voltar); await settle();
  expect(world.server.quotes.map(q => q.client_name)).toEqual(['Bruno', 'Ana']); expect(line()).toBeNull();
});
it('do zero for one that never got there', async () => {
  await lost('fail'); list(); await reload(); await tap(TENTAR);
  await waitFor(() => expect(field(t.oQue)).toHaveValue('Faxina'));
  await tap(t.doZero); await waitFor(() => expect(field(t.oQue)).toHaveValue(''));
  await tap(t.voltar); await settle(); expect(line()).toBeNull(); expect(world.server.quotes).toHaveLength(0);
});
it('accepted meanwhile: no line, opens answered, Novo blank', async () => {
  await lost(); world.server.quotes = world.server.quotes.map(q => ({ ...q, status: 'accepted' })); list(); await reload();
  await screen.findByRole('button', { name: 'Abrir Faxina' }); expect(line()).toBeNull();
  await tap('Abrir Faxina'); await screen.findByRole('link', { name: t.cobrar });
  await tap(t.voltar); await tap(NEW); await screen.findByLabelText(t.oQue); expect(field(t.oQue)).toHaveValue('');
});
it('accepted, while the page in front still has the lost one', async () => {
  await lost(); world.server.quotes = world.server.quotes.map(q => ({ ...q, status: 'accepted' }));
  await retype(PRICE, '10'); await tap(t.enviar); await screen.findByRole('alert');
  expect(world.server.quotes).toHaveLength(1); expect(world.server.quotes[0]).toMatchObject({ status: 'accepted', total_cents: 18000 });
  await tap(t.voltar); await settle(); expect(line()).toBeNull();
});
it('saved as draft, lost, reload, deleted: nothing comes back', async () => {
  world.server.hold = c => c.op === 'insert';
  await visit(); await tap(NEW); await write('Ana', 'Faxina', '180'); await tap(t.salvar); await answer(0, 'lost'); world.server.hold = () => false;
  list(); await reload(); await tap('Abrir Faxina'); await userEvent.click(await screen.findByText(t.outras));
  await tap('Excluir rascunho'); await tap('Sim, excluir'); await screen.findByRole('button', { name: NEW }); await settle();
  expect(line()).toBeNull(); expect(world.server.quotes).toHaveLength(0);
  await tap(NEW); await screen.findByLabelText(t.oQue); expect(field(t.oQue)).toHaveValue('');
});
it('kept draft, price 250 on its way, leaves and comes back: what is shown', async () => {
  await lost(); list(); await reload(); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  world.server.hold = c => c.op === 'update'; await retype(PRICE, '250'); await tap(t.enviar); await settle();
  await tap(t.voltar); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  await answer(1); await answer(2); await answer(3);
  expect(field(PRICE)).toHaveValue('250');
});

it('old screens: another Carlos picked, name shortened, fails, opened again', async () => {
  world.clients = [...CLIENTS, SOUZA]; world.server.quotes = [quoteRow({ status: 'draft' })];
  await visit('/pro/orcamentos?ui=antiga'); await tap('Abrir Reforma');
  await userEvent.selectOptions(await screen.findByLabelText('Cliente cadastrado'), 'cli-9');
  await retype('Nome do cliente', 'Carlos');
  world.server.hold = c => c.op === 'update'; await tap('Salvar e enviar ao cliente'); await answer(0, 'fail'); world.server.hold = () => false;
  await tap('Voltar à lista'); await tap(TENTAR); await screen.findByLabelText('Título');
  await tap('Salvar e enviar ao cliente'); await screen.findByText(/Orçamento enviado/);
  expect(world.server.quotes[0].client_phone).toBe(SOUZA.phone);
});
it('old screens: insert lost, price changed, tried again from the list, once, nothing on the phone', async () => {
  await visit('/pro/orcamentos?ui=antiga'); await tap(NEW); await screen.findByLabelText('Título');
  await retype('Título', 'Faxina'); await retype('Nome do cliente', 'Ana'); await retype('Item 1: descrição', 'x'); await retype('Item 1: preço unitário (R$)', '180');
  world.server.hold = c => c.op === 'insert'; await tap('Salvar rascunho'); await answer(0, 'lost'); world.server.hold = () => false;
  await tap('Voltar à lista'); await tap(TENTAR); await screen.findByLabelText('Título');
  await retype('Item 1: preço unitário (R$)', '250'); await tap('Salvar alterações'); await screen.findByText('Orçamento salvo.');
  expect(world.server.quotes).toHaveLength(1); expect(world.server.quotes[0].total_cents).toBe(25000);
  expect(Object.keys(localStorage).filter(k => k.includes('orcamento:'))).toEqual([]);
});
it('insert of Carlos Dias lost, Carlos Souza picked and shortened (no number shown), opened from the list after reload', async () => {
  world.clients = [...CLIENTS, SOUZA];
  world.server.hold = c => c.op === 'insert';
  await visit('/pro/orcamentos?cliente=cli-1'); await write('Carlos Dias', 'Faxina', '180'); await tap(t.enviar); await answer(0, 'lost'); world.server.hold = () => false;
  await more(); await userEvent.selectOptions(field('Cliente cadastrado'), 'cli-9'); await retype(t.cliente, 'Carlos');
  list(); await reload(); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  await tap(t.enviar); await screen.findByRole('link', { name: t.abrir });
  expect(world.server.quotes[0].client_phone).not.toBe('+5511987654321');
});

// The name corrected after a try that did not get there: the phone and the link go with the person, and never with another one.
const first = async (card: string, name: string, how: 'fail' | 'lost') => {
  await visit(card); await write(name, 'Faxina', '180');
  world.server.hold = c => c.op === 'insert'; await tap(t.enviar); await answer(0, how); world.server.hold = () => false;
};
const finish = async () => { await tap(t.enviar); await screen.findByRole('link', { name: t.abrir }); };
const D = '+5511977770000', C = '+5511987654321';
for (const how of ['fail', 'lost'] as const) {
  it(`surname typo corrected after ${how}`, async () => {
    await first('/pro/orcamentos?cliente=cli-2', 'Daniel Rcha', how);
    await retype(t.cliente, 'Daniel Rocha'); await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: D, provider_client_id: 'cli-2' });
  });
  it(`surname taken off after ${how}`, async () => {
    await first('/pro/orcamentos?cliente=cli-2', 'Daniel Rocha', how);
    await retype(t.cliente, 'Daniel'); await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: D, provider_client_id: 'cli-2' });
  });
  it(`first name typo corrected after ${how}`, async () => {
    await first('/pro/orcamentos?cliente=cli-1', 'Crlos Dias', how);
    await retype(t.cliente, 'Carlos Dias'); await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: C, provider_client_id: 'cli-1' });
  });
  it(`same as A, opened again from the list after ${how}`, async () => {
    await first('/pro/orcamentos?cliente=cli-2', 'Daniel Rcha', how);
    await tap(t.voltar); await tap(TENTAR); await screen.findByLabelText(t.oQue);
    await retype(t.cliente, 'Daniel Rocha'); await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: D, provider_client_id: 'cli-2' });
  });
}
it('control: surname typo corrected before the first send', async () => {
  await visit('/pro/orcamentos?cliente=cli-2'); await write('Daniel Rcha', 'Faxina', '180'); await retype(t.cliente, 'Daniel Rocha'); await finish();
  expect(world.server.quotes[0]).toMatchObject({ client_phone: D, provider_client_id: 'cli-2' });
});
it('saved quote: first name typo, update fails, corrected', async () => {
  world.server.quotes = [quoteRow({ status: 'draft' })]; await visit(); await tap('Abrir Reforma'); await retype(t.cliente, 'Crlos Dias');
  world.server.hold = c => c.op === 'update'; await tap(t.enviar); await answer(0, 'fail'); world.server.hold = () => false;
  await retype(t.cliente, 'Carlos Dias'); await finish();
  expect(world.server.quotes[0]).toMatchObject({ client_phone: C, provider_client_id: 'cli-1' });
});
it('hand number, fails, other name, reload', async () => {
  await visit(); await tap(NEW); await write('Ana', 'Faxina', '180'); await more(); await retype(PHONE, '11 95555-1234');
  world.server.hold = c => c.op === 'insert'; await tap(t.enviar); await answer(0, 'lost'); world.server.hold = () => false;
  window.history.pushState(null, '', '/pro/orcamentos'); await reload(); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  await retype(t.cliente, 'Bruno'); await settle(); await finish();
  expect(world.server.quotes[0]).toMatchObject({ client_name: 'Bruno', client_phone: ANA_STORED });
});
it('saved: shortened, fails, reopened, other person of the same card', async () => {
  world.server.quotes = [quoteRow({ status: 'sent' })]; await visit(); await tap('Abrir Reforma'); await retype(t.cliente, 'Carlos'); await retype(PRICE, '500');
  world.server.hold = c => c.op === 'update'; await tap(t.enviar); await answer(0, 'fail'); world.server.hold = () => false;
  await tap(t.voltar); await tap(TENTAR); await screen.findByLabelText(PRICE); await finish();
  expect(world.server.quotes).toHaveLength(1); expect(world.server.quotes[0]).toMatchObject({ client_phone: C, total_cents: 50000 });
});
it('same phone typed, blank name, fails, then card name picked', async () => {
  await visit(); await tap(NEW); await write('', 'Faxina', '180'); await more(); await retype(PHONE, '11 95555-1234');
  world.server.hold = c => c.op === 'insert'; await tap(t.enviar); await answer(0, 'lost'); world.server.hold = () => false;
  await userEvent.selectOptions(field('Cliente cadastrado'), 'cli-1'); await finish();
  expect(world.server.quotes[0]).toMatchObject({ client_phone: C, provider_client_id: 'cli-1' });
});
const ANA_PHONE = '11 95555-1234', ANA_STORED = '+5511955551234';
for (const how of ['fail', 'lost'] as const) it(`card Carlos, for Ana with her number, ${how}, reopened, name back to Carlos Dias`, async () => {
  await visit('/pro/orcamentos?cliente=cli-1'); await write('Ana', 'Faxina', '180'); await more(); await retype(PHONE, ANA_PHONE);
  world.server.hold = c => c.op === 'insert'; await tap(t.enviar); await answer(0, how); world.server.hold = () => false;
  list(); await reload(); await tap(how === 'fail' ? TENTAR : 'Abrir Faxina'); await screen.findByLabelText(PRICE);
  await retype(t.cliente, 'Carlos Dias'); await finish();
  expect(world.server.quotes[0].client_phone).not.toBe(ANA_STORED);
});
it('saved quote of Carlos, for Ana with her number, update fails, reopened, name back', async () => {
  world.server.quotes = [quoteRow({ status: 'draft' })]; await visit(); await tap('Abrir Reforma'); await retype(t.cliente, 'Ana'); await more(); await retype(PHONE, ANA_PHONE);
  world.server.hold = c => c.op === 'update'; await tap(t.enviar); await answer(0, 'fail'); world.server.hold = () => false;
  await tap(t.voltar); await tap(TENTAR); await screen.findByLabelText(PRICE);
  await retype(t.cliente, 'Carlos Dias'); await finish();
  expect(world.server.quotes[0].client_phone).not.toBe(ANA_STORED);
});
it('update answer lost with new price, reload, opened', async () => {
  world.server.quotes = [quoteRow({ status: 'draft' })]; await visit(); await tap('Abrir Reforma'); await screen.findByLabelText(PRICE); await retype(PRICE, '500');
  world.server.hold = c => c.op === 'update'; await tap(t.enviar); await answer(0, 'lost'); world.server.hold = () => false;
  list(); await reload(); await tap('Abrir Reforma'); await screen.findByLabelText(PRICE);
  await finish(); expect(world.server.quotes).toHaveLength(1); expect(world.server.quotes[0]).toMatchObject({ total_cents: 50000, client_phone: C });
});
it('lost one saved later on, reload: server version, no old draft', async () => {
  await first('/pro/orcamentos?cliente=cli-1', 'Carlos Dias', 'lost'); await retype(PRICE, '250'); await finish();
  list(); await reload(); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  expect(field(PRICE)).toHaveValue('250,00'); expect(world.server.quotes[0]).toMatchObject({ client_phone: C, provider_client_id: 'cli-1' });
  expect(Object.keys(localStorage).filter(k => k.includes('orcamento:'))).toEqual([]);
});
it('sent, and then the surname corrected with the form still open', async () => {
  await visit('/pro/orcamentos?cliente=cli-1'); await write('Carlos Dias', 'Faxina', '180'); await finish();
  await retype(t.cliente, 'Carlos Diaz'); await finish();
  expect(world.server.quotes).toHaveLength(1);
  expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Diaz', client_phone: C, provider_client_id: 'cli-1' });
});
it('its answer lost, opened as a saved one, and then the surname corrected', async () => {
  await first('/pro/orcamentos?cliente=cli-1', 'Carlos Dias', 'lost');
  list(); await reload(); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  await retype(t.cliente, 'Carlos Diaz'); await finish();
  expect(world.server.quotes).toHaveLength(1);
  expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Diaz', client_phone: C, provider_client_id: 'cli-1' });
});
it('surname corrected and another number typed, its answer lost: opened again, the number is still the one typed', async () => {
  await visit('/pro/orcamentos?cliente=cli-1'); await write('Carlos Diaz', 'Faxina', '180'); await more(); await retype(PHONE, ANA_PHONE);
  world.server.hold = c => c.op === 'insert'; await tap(t.enviar); await answer(0, 'lost'); world.server.hold = () => false;
  list(); await reload(); await tap('Abrir Faxina'); await screen.findByLabelText(PRICE);
  await finish();
  expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Diaz', client_phone: ANA_STORED });
});
it('a number typed again after the client is picked is the one that goes', async () => {
  await visit(); await tap(NEW); await write('Carlos', 'Faxina', '180'); await more(); await retype(PHONE, ANA_PHONE);
  world.server.hold = c => c.op === 'insert'; await tap(t.enviar); await answer(0, 'fail'); world.server.hold = () => false;
  await tap(t.voltar); await tap(TENTAR); await screen.findByLabelText(PRICE);
  await userEvent.selectOptions(field('Cliente cadastrado'), 'cli-1'); await retype(PHONE, ANA_PHONE); await finish();
  expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Dias', client_phone: ANA_STORED, provider_client_id: 'cli-1' });
});
