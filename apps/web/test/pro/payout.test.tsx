import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
const { features } = await import('../../config/features');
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
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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
    // With something missing, the button says what and takes the person there
    await user.click(inside.getByRole('button', { name: t.chave.guardar }));
    expect(inside.getByText(t.chave.faltaTipo)).toBeInTheDocument();
    await user.click(inside.getByRole('radio', { name: 'CPF' }));
    await user.click(inside.getByRole('button', { name: t.chave.guardar }));
    expect(inside.getByText(t.chave.falta)).toBeInTheDocument();
    expect(inside.getByLabelText(/^Chave Pix/)).toHaveFocus();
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

  it('on a slow network, the clock never brings back what was there before the money left', async () => {
    summary.key = KEY;
    renderPro('/pro/ganhos');
    const inside = await card();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    fireEvent.click(inside.getByRole('button', { name: t.botao }));
    fireEvent.click(inside.getByRole('button', { name: /^Enviar R/ }));
    await act(async () => {});
    expect(inside.getByText(/Você não precisa pedir de novo/)).toBeInTheDocument();
    expect(inside.getByText(money('0,00'))).toBeInTheDocument();

    // The next read is asked for and takes long
    let arrive!: (value: unknown) => void;
    fake.functionsHandlers['provider-payout'] = (() => new Promise(resolve => { arrive = resolve; })) as never;
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(inside.getByText(money('0,00'))).toBeInTheDocument();
    expect(inside.queryByText(money('90,00'), { selector: 'p.text-2xl' })).not.toBeInTheDocument();
    expect(inside.queryByRole('button', { name: t.botao })).not.toBeInTheDocument();
    await act(async () => arrive(functionData({ ...summary, last: last('paid', { fee_cents: 0, finished_at: '2030-01-02T12:00:00Z' }) })));
    vi.useRealTimers();
    await waitFor(() => expect(inside.queryByText(/Você não precisa pedir de novo/)).not.toBeInTheDocument());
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

  it('with the switch off, says where the money is and who passes it to the bank; with it on, the person does it alone', async () => {
    const where = 'O dinheiro que os clientes pagam fica na sua conta de recebimento. Para passar para o seu banco, fale com a gente.';
    state.on = false;
    const off = renderPro('/pro/ganhos');
    expect(await screen.findByText(where)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Falar com uma pessoa' })).toHaveAttribute('href', '/sac');
    off.unmount();

    // On WhatsApp the first message already says what it is about
    vi.spyOn(features, 'conciergeWhatsApp', 'get').mockReturnValue('5511900000000');
    const chat = renderPro('/pro/ganhos');
    await screen.findByText(where);
    const link = screen.getByRole('link', { name: /^Falar com uma pessoa/ }).getAttribute('href') ?? '';
    expect(link).toMatch(/^https:\/\/wa\.me\/5511900000000/);
    expect(new URL(link).searchParams.get('text')).toBe('Olá! Quero passar para o meu banco o dinheiro que recebi no WorkEasy.');
    chat.unmount();

    state.on = true;
    renderPro('/pro/ganhos');
    await card();
    expect(screen.queryByText(where)).not.toBeInTheDocument();
  });

  it('shows and asks nothing with the switch off', async () => {
    state.on = false;
    renderPro('/pro/ganhos');
    expect(await screen.findByText('Seus trabalhos')).toBeInTheDocument();
    expect(screen.queryByText(t.titulo)).not.toBeInTheDocument();
    expect(asked).toHaveLength(0);
  });
});
