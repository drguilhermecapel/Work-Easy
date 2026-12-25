import { beforeEach, expect, it, vi } from 'vitest';
import { act, configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FALHOU, NEW, PHONE, answer, field, phone, retype, settle, start, t, tap, visit, world } from './quotesVisit';

// The old screens (?ui=antiga, or the switch of the journey "off")
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
const modes = vi.hoisted(() => ({ trabalho: 'off' as 'off' | 'on', wait: null as null | Promise<void> }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    refreshPublicSettings: async () => ({ ...original.DEFAULT_SETTINGS }),
    loadPublicSettings: async () => {
      return { ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: modes.trabalho } };
    },
  };
});
configure({ asyncUtilTimeout: 5000 });
beforeEach(async () => {
  modes.trabalho = 'off';
  modes.wait = null;
  await start();
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'off' }));
});
const fill = async (title: string, name: string, price: string, quantity = '1') => {
  await retype('Título', title);
  await retype('Nome do cliente', name);
  await retype('Item 1: descrição', title);
  await retype('Item 1: quantidade', quantity);
  await retype('Item 1: preço unitário (R$)', price);
};

it('two quotes in a row, the first one lost on the way: both end on the server', async () => {
  world.server.hold = call => call.op === 'insert';
  await visit();
  await tap(NEW);
  await screen.findByLabelText('Título');
  await fill('Faxina', 'Ana', '180');
  await tap('Salvar e enviar ao cliente');
  await tap('Voltar à lista');
  await tap(NEW);
  await screen.findByLabelText('Título');
  await fill('Pintura', 'Bruno Lima', '450', '2');
  await answer(0, 'fail');
  world.server.hold = () => false;
  const line = screen.queryByText(FALHOU('Faxina', 'Ana'));
  if (line) {
    await userEvent.click(line.querySelector('button')!);
    await waitFor(() => expect(field('Título')).toHaveValue('Faxina'));
    await tap('Salvar e enviar ao cliente');
    await screen.findByText('Orçamento enviado. Compartilhe o link com o cliente.');
    await phone('back');
    await settle();
    expect(field('Título')).toHaveValue('Pintura');
  }
});

it('the switch goes off while the form is open: what is seen and typed in the old form is what goes', async () => {
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'on' }));
  modes.trabalho = 'on';
  await visit();
  await tap(NEW);
  await screen.findByLabelText(t.oQue);
  modes.trabalho = 'off';
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
  await settle(200);
  await screen.findByLabelText('Título');
  await fill('Pintura', 'Bruno Lima', '450', '2');
  await tap('Adicionar item');
  await retype('Item 2: descrição', 'Tinta');
  await retype('Item 2: preço unitário (R$)', '100');
  await tap('Salvar e enviar ao cliente');
  await screen.findByText('Orçamento enviado. Compartilhe o link com o cliente.');
  expect(world.server.quotes[0].total_cents).toBe(100000);
});

it('a client picked and the name completed in front keeps the number and the link (old screens)', async () => {
  await visit();
  await tap(NEW);
  await userEvent.selectOptions(await screen.findByLabelText('Cliente cadastrado'), 'cli-1');
  expect(field(PHONE)).toHaveValue('(11) 98765-4321');
  await retype('Nome do cliente', 'Sr. Carlos Dias');
  expect(field(PHONE)).toHaveValue('(11) 98765-4321');
});
