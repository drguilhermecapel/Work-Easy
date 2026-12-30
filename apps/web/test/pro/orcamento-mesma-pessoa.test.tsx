import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configure, screen } from '@testing-library/react';
import { quoteRow } from './quotesServer';
import { PHONE, PRICE, TENTAR, answer, more, retype, start, t, tap, visit, world, write } from './quotesVisit';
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

// The quote goes to the WhatsApp of the person whose name is on it (lib/samePerson.ts).
const CARLOS = '+5511987654321';
const TYPED = '11 95555-1234', STORED = '+5511955551234';
const finish = async () => { await tap(t.enviar); return (await screen.findByRole('link', { name: t.abrir })).getAttribute('href'); };
const failing = async (op: 'insert' | 'update') => {
  world.server.hold = c => c.op === op;
  await tap(t.enviar);
  await answer(0, 'fail');
  world.server.hold = () => false;
  await tap(t.voltar);
  await tap(TENTAR);
  await screen.findByLabelText(PRICE);
};

describe('a saved quote of Carlos Dias', () => {
  it('given to Carlos Souza in the same form: neither the number nor the link goes', async () => {
    await visit('/pro/orcamentos?cliente=cli-1');
    await write('Carlos Dias', 'Faxina', '180');
    await finish();
    await retype(t.cliente, 'Carlos Souza');
    expect(await finish()).toMatch(/wa\.me\/\?/);
    expect(world.server.quotes).toHaveLength(1);
    expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Souza', client_phone: null, provider_client_id: null });
  });
  it('the same, opened from the list', async () => {
    world.server.quotes = [quoteRow({ status: 'sent' })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Carlos Souza');
    await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: null, provider_client_id: null });
  });
  it('typed for Carlos Souza and back to Carlos Dias before saving: nothing is lost', async () => {
    world.server.quotes = [quoteRow({ status: 'draft' })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Carlos Souza');
    await retype(t.cliente, 'Carlos Dias');
    await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: CARLOS, provider_client_id: 'cli-1' });
  });
  it('saved with a letter missing in the first name, and corrected: the number stays', async () => {
    world.server.quotes = [quoteRow({ status: 'draft', client_name: 'Calros Dias' })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Carlos Dias');
    await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: CARLOS, provider_client_id: 'cli-1' });
  });
});

describe('a number typed by hand, the sending fails, opened again, and the name corrected', () => {
  it('a new quote from the card: the number typed goes', async () => {
    await visit('/pro/orcamentos?cliente=cli-1');
    await write('Crlos Dias', 'Faxina', '180');
    await more();
    await retype(PHONE, TYPED);
    await failing('insert');
    await retype(t.cliente, 'Carlos Dias');
    await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_name: 'Carlos Dias', client_phone: STORED, provider_client_id: 'cli-1' });
  });
  it('a saved quote: the same', async () => {
    world.server.quotes = [quoteRow({ status: 'draft' })];
    await visit();
    await tap('Abrir Reforma');
    await retype(t.cliente, 'Crlos Dias');
    await more();
    await retype(PHONE, TYPED);
    await failing('update');
    await retype(t.cliente, 'Carlos Dias');
    await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: STORED, provider_client_id: 'cli-1' });
  });
  it('typed for Carlos Souza, and the name back to Carlos Dias: the number of Souza does not go', async () => {
    await visit('/pro/orcamentos?cliente=cli-1');
    await write('Carlos Souza', 'Faxina', '180');
    await more();
    await retype(PHONE, TYPED);
    await failing('insert');
    await retype(t.cliente, 'Carlos Dias');
    await finish();
    expect(world.server.quotes[0]).toMatchObject({ client_phone: CARLOS, provider_client_id: 'cli-1' });
  });
});
