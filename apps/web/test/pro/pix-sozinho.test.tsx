import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ganhos } from '../../copy/trabalho/ganhos';
import { receber as t } from '../../copy/trabalho/receber';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, functionData, ok, providerRow, signInProvider, type ProFake } from './fake';

// DD240: with the payment kept until the client confirms, who works only says a Pix key.
const state = vi.hoisted(() => ({ on: true }));
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' }, escrowEnabled: state.on }),
  };
});
const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

const KEY = { type: 'cpf', mask: '***.982.247-**', usable_at: '2030-01-01T12:00:00Z', ready: true };
const sent = (extra: object) => ({
  id: 'p1', amount_cents: 19801, fee_cents: 0, key_type: 'cpf', key_mask: KEY.mask, status: 'paid', failure_reason: null, created_at: '2030-01-01T12:00:00Z', finished_at: '2030-01-02T12:00:00Z', ...extra,
});
const money = (value: string) => new RegExp(`R\\$\\s${value}`);
let summary: Record<string, unknown>;
let savedAt: string | null;
let accounts: number;

beforeEach(() => {
  state.on = true;
  savedAt = null;
  accounts = 0;
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    bookings: () => ok([]), payments: () => ok([]), provider_clients: () => ok([]), subscriptions: () => ok(null), quotes: () => ok([]),
    provider_payment_accounts: () => { accounts++; return ok(null); },
  };
  fake.rpcs.my_receiving_key = (() => ok({ kept: true, saved_at: savedAt })) as never;
  summary = { available_cents: 0, held_cents: 0, key: null, last: null, automatic: { on: true, waiting_cents: 0, released_cents: 0, last: null } };
  fake.functionsHandlers['provider-payout'] = ((body: { action: string }) => {
    if (body.action === 'save_key') {
      savedAt = '2030-01-01T12:00:00Z';
      summary = { ...summary, key: KEY };
    }
    return functionData(summary);
  }) as never;
});

describe('Ganhos with the payment kept', () => {
  it('asks for the Pix key alone, and then shows that the money goes by itself', async () => {
    const user = userEvent.setup();
    const { container } = renderPro('/pro/ganhos#recebimento');
    await screen.findByRole('heading', { name: t.chave.titulo });
    expect(accounts).toBe(0);
    await user.click(screen.getByLabelText('CPF'));
    await user.type(screen.getByLabelText(t.chave.campo), '529.982.247-25');
    await user.click(screen.getByRole('button', { name: t.chave.guardar }));
    expect(await screen.findByRole('heading', { name: t.sozinho.titulo })).toBeInTheDocument();
    expect(screen.getByText(t.sozinho.texto(KEY.mask))).toBeInTheDocument();
    // Nothing to take out by hand
    expect(screen.queryByRole('button', { name: t.botao })).not.toBeInTheDocument();
    expect(screen.queryByText(t.titulo)).not.toBeInTheDocument();
    expectAccessibleScreen(container);
  });

  it('says what waits for the client, what is on the way and what was sent', async () => {
    savedAt = '2030-01-01T12:00:00Z';
    summary = { ...summary, key: KEY, automatic: { on: true, waiting_cents: 5000, released_cents: 7000, last: sent({}) } };
    renderPro('/pro/ganhos');
    expect(await screen.findByText(money('50,00'))).toHaveTextContent('esperam o cliente confirmar');
    expect(screen.getByText(money('70,00'))).toHaveTextContent('já foram confirmados');
    expect(screen.getByText(money('198,01'))).toHaveTextContent('02/01/2030');
  });

  it('asks for another key when the bank refused this one', async () => {
    savedAt = '2030-01-01T12:00:00Z';
    summary = { ...summary, key: KEY, automatic: { on: true, waiting_cents: 0, released_cents: 7000, last: sent({ status: 'failed', failure_reason: 'key' }) } };
    renderPro('/pro/ganhos');
    expect(await screen.findByText(t.sozinho.chaveRecusada)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.trocar })).toBeInTheDocument();
  });

  it('keeps the full account for the charges to own clients, at an address of its own', async () => {
    renderPro('/pro/ganhos#conta');
    await waitFor(() => expect(accounts).toBeGreaterThan(0));
    expect(await screen.findByLabelText('CPF ou CNPJ')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.chave.titulo })).not.toBeInTheDocument();
  });

  it('still shows what is kept after the switch goes off', async () => {
    state.on = false;
    fake.tables.payments = () => ok([{
      id: 'pay-1', booking_id: 'b1', quote_id: null, amount_cents: 5000, platform_fee_cents: 0, status: 'received', escrow: true,
      received_at: '2030-01-01T12:00:00Z', created_at: '2030-01-01T12:00:00Z', updated_at: '2030-01-01T12:00:00Z', expected_credit_on: null,
    }]);
    summary = { ...summary, key: KEY, automatic: { on: false, waiting_cents: 5000, released_cents: 0, last: null } };
    renderPro('/pro/ganhos');
    expect(await screen.findByText(ganhos.situacao.guardado)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: t.sozinho.titulo })).toBeInTheDocument();
  });
});
