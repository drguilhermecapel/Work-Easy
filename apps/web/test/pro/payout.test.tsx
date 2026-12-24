import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { receber as t } from '../../copy/trabalho/receber';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, functionData, functionError, ok, providerRow, signInProvider, type ProFake } from './fake';

// Plan QT-12: "Receber no meu Pix" in the earnings.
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
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' }, payoutEnabled: state.on }),
  };
});
const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

type Body = { action: string; request_id?: string; key_type?: string; key?: string };
const KEY = { type: 'cpf', mask: '***.982.247-**', usable_at: '2030-01-01T12:00:00Z', ready: true };
const last = (status: string, extra: object = {}) => ({
  id: 'p1', amount_cents: 9000, fee_cents: null, key_type: 'cpf', key_mask: KEY.mask, status, failure_reason: null, created_at: '2030-01-01T12:00:00Z', finished_at: null, ...extra,
});
let summary: Record<string, unknown>;
let asked: Body[];
let onRequest: () => unknown;

beforeEach(() => {
  state.on = true;
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    bookings: () => ok([]), payments: () => ok([]), provider_clients: () => ok([]), subscriptions: () => ok(null), quotes: () => ok([]),
    provider_payment_accounts: () => ok({ status: 'active', created_at: '2030-01-01T12:00:00Z' }),
  };
  summary = { available_cents: 9000, held_cents: 0, key: null, last: null };
  asked = [];
  onRequest = () => functionData((summary = { ...summary, available_cents: 0, last: last('sent') }));
  fake.functionsHandlers['provider-payout'] = ((body: Body) => {
    asked.push(body);
    if (body.action === 'save_key') summary = { ...summary, key: KEY };
    return body.action === 'request' ? onRequest() : functionData(summary);
  }) as never;
});

const card = async () => within((await screen.findByRole('region', { name: t.titulo })) as HTMLElement);
const money = (value: string) => new RegExp(`R\\$\\s${value}`);

describe('Receber no meu Pix', () => {
  it('asks for the key once, shows it masked and sends after one confirmation', async () => {
    const user = userEvent.setup();
    renderPro('/pro/ganhos');
    const inside = await card();
    expect(inside.getByText(money('90,00'))).toBeInTheDocument();
    await user.click(inside.getByRole('button', { name: t.botao }));
    await user.click(inside.getByRole('radio', { name: 'CPF' }));
    await user.type(inside.getByLabelText(t.chave.campo), '529.982.247-25');
    expectAccessibleScreen();
    await user.click(inside.getByRole('button', { name: t.chave.guardar }));
    expect(await inside.findByText(/para a chave \*\*\*\.982\.247-\*\*/)).toBeInTheDocument();
    expect(asked.some(item => item.action === 'request')).toBe(false);
    await user.dblClick(inside.getByRole('button', { name: /^Enviar R/ }));
    expect(await inside.findByText(/Você não precisa pedir de novo/)).toBeInTheDocument();
    expect(asked.filter(item => item.action === 'request')).toHaveLength(1);
    expect(inside.queryByRole('button', { name: t.botao })).not.toBeInTheDocument();
  });

  it('repeats the same request when the answer did not come', async () => {
    const user = userEvent.setup();
    summary.key = KEY;
    const works = onRequest;
    onRequest = () => functionError(504, 'upstream_timeout');
    renderPro('/pro/ganhos');
    const inside = await card();
    await user.click(inside.getByRole('button', { name: t.botao }));
    await user.click(inside.getByRole('button', { name: /^Enviar R/ }));
    expect(await inside.findByRole('alert')).toBeInTheDocument();
    onRequest = works;
    await user.click(inside.getByRole('button', { name: /^Enviar R/ }));
    expect(await inside.findByText(/Você não precisa pedir de novo/)).toBeInTheDocument();
    const ids = asked.filter(item => item.action === 'request').map(item => item.request_id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
  });

  it('explains a wrong key, and says where the held part is', async () => {
    summary = { available_cents: 9000, held_cents: 5000, key: KEY, last: last('failed', { failure_reason: 'key', finished_at: '2030-01-01T12:00:00Z' }) };
    renderPro('/pro/ganhos');
    const inside = await card();
    expect(inside.getByText(t.falhou.key)).toBeInTheDocument();
    expect(inside.getByText(/R\$\s50,00 ficam guardados/)).toBeInTheDocument();
    expect(inside.getByRole('link', { name: t.ajuda })).toHaveAttribute('href', '/sac');
    expect(inside.getByRole('button', { name: t.trocar })).toBeInTheDocument();
  });

  it('a new key that still waits shows from when it counts', async () => {
    summary.key = { ...KEY, ready: false };
    renderPro('/pro/ganhos');
    const inside = await card();
    expect(inside.getByText(/a chave nova vale a partir de 01\/01\/2030/)).toBeInTheDocument();
    expect(inside.queryByRole('button', { name: t.botao })).not.toBeInTheDocument();
  });

  it('shows and asks nothing with the switch off', async () => {
    state.on = false;
    renderPro('/pro/ganhos');
    expect(await screen.findByText('Seus trabalhos')).toBeInTheDocument();
    expect(screen.queryByText(t.titulo)).not.toBeInTheDocument();
    expect(asked).toHaveLength(0);
  });
});
