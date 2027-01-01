import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SETTING_KEYS, SURFACE_KEYS } from '../../config/features';
import { validade } from '../../copy/admin/hoje';
import { chaves, ligado as t } from '../../copy/admin/ligado';
import { CHANNELS } from '../../services/admin';
import { CHANNELS as REPORTED } from '../../supabase/functions/_shared/channel-status';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../lib/supabase', async () => {
  const { createAdminFake, current } = await import('./fake');
  return { supabase: createAdminFake(() => current.world), backendEnabled: true };
});

const { callsOf, fake, renderAdmin, resetWorld } = await import('./harness');

// Plan FD-12: one screen answers "what is on?".
const row = (key: string, value: unknown, over: Record<string, unknown> = {}) =>
  ({ key, value, internal: false, has_effect: true, changed_at: null, changed_by: null, ...over });
const board = (over: Record<string, unknown> = {}) => ({
  settings: [
    row('notify_failover_enabled', false, { internal: true }),
    row('commission_enabled', false),
    row('device_push_enabled', false),
    row('live_updates_enabled', true, { changed_at: '2026-12-20T15:00:00Z', changed_by: 'Ana Admin' }),
    row('provider_review_sla_days', 3),
    row('ride_address', { autosearch: false, reverse: true, guest: false }),
    row('escrow_enabled', false),
    row('commission_cap_cents', null, { has_effect: false }),
    row('chave_futura', 7),
  ],
  rides: {
    environment: 'live',
    domains: [{ domain: 'network', label: 'Rede própria', active: 0, pending: 1 }, { domain: 'signal', label: 'Sinais da corrida', active: 1, pending: 0 }],
    signals: [
      { signal: 'location', enabled: true, evidence_ref: 'PAR-1', valid_until: '2027-06-01T15:00:00Z' },
      { signal: 'push', enabled: false, evidence_ref: null, valid_until: null },
    ],
  },
  validities: [
    { item: 'ride_insurance', label: 'Seguro das corridas', due_at: '2027-12-13T15:00:00Z', days_left: 356 },
    { item: 'ai_pilot', label: 'Grupo de teste da IA', due_at: '2026-12-29T15:00:00Z', days_left: 7 },
  ],
  channels: [
    { channel: 'email', configured: true, reported_at: '2026-12-22T12:00:00Z' },
    { channel: 'whatsapp', configured: false, reported_at: '2026-12-22T12:00:00Z' },
  ],
  ai_pilot_accounts: 2,
  ...over,
});
const line = (name: string) => screen.getByRole('heading', { level: 3, name }).closest('li') as HTMLElement;

describe('O que está ligado (plan FD-12)', () => {
  const user = userEvent.setup();
  beforeEach(() => resetWorld({ tables: { admin_switchboard: [board()] } }));
  const open = async () => {
    const view = renderAdmin('/admin/ligado');
    await screen.findByRole('heading', { name: t.validades.titulo });
    return view;
  };

  it('has plain words for every setting the app reads and every one the migrations create', () => {
    const dir = `${process.cwd()}/supabase/migrations`;
    const created = readdirSync(dir).flatMap(file =>
      [...readFileSync(`${dir}/${file}`, 'utf8').matchAll(/insert into public\.platform_settings[^;]*;/gi)]
        // A row of the statement opens its parenthesis on its own; one stuck to a name belongs to a function, not to a key
        .flatMap(([statement]) => [...statement.matchAll(/(?<!\w)\(\s*'([a-z_]+)'/g)].map(match => match[1])));
    expect(created.length).toBeGreaterThan(20);
    // Their migrations delete them: the list of other ride apps (DD235) and the choice of the old screens (DD250)
    const deleted = ['ride_guest_external_enabled', 'ui_journeys'];
    for (const key of deleted) expect(chaves[key]).toBeUndefined();
    const missing = new Set([...created, ...Object.keys(SETTING_KEYS), ...Object.keys(SURFACE_KEYS), 'ride_address'].filter(key => !deleted.includes(key) && !chaves[key]));
    expect([...missing]).toEqual([]);
    for (const [key, text] of Object.entries(chaves)) expect(Boolean(text.efeito || (text.ligada && text.desligada)), key).toBe(true);
  });

  it('knows every channel the functions report', () => {
    expect([...CHANNELS]).toEqual([...REPORTED]);
  });

  it('shows the state, the effect, and who changed each thing and when', async () => {
    const { container } = await open();
    const live = within(line(chaves.live_updates_enabled.titulo));
    expect(live.getByText(t.estado.ligada)).toBeInTheDocument();
    expect(live.getByText(chaves.live_updates_enabled.ligada!)).toBeInTheDocument();
    expect(live.getByText(t.mudouPor('Ana Admin', '20/12/2026 12:00'))).toBeInTheDocument();
    expect(within(line('chave_futura')).getByText('7')).toBeInTheDocument();
    expect(screen.getByText('E-mail').closest('li')).toHaveTextContent(t.canais.sim);
    expect(screen.getByText('WhatsApp').closest('li')).toHaveTextContent(t.canais.nao);
    expect(screen.getByText(t.canais.nomes.ai).closest('li')).toHaveTextContent(t.canais.semNoticia);
    expect(screen.getByText('Rede própria').closest('li')).toHaveTextContent(t.corridas.esperando(1));
    expect(screen.getByText(t.corridas.sinais.location).closest('li')).toHaveTextContent(t.validades.linha('01/06/2027'));
    expect(screen.getByText('Política de Privacidade').closest('li')).toHaveTextContent(t.legais.rascunho);
    expect(screen.getByText('Seguro das corridas').closest('li')).toHaveTextContent('Vale até 13/12/2027');
    expectAccessibleScreen(container);
  });

  it('offers no way to turn on what has no effect, and sends money to Configurações', async () => {
    await open();
    const held = within(line(chaves.commission_cap_cents.titulo));
    expect(held.getByText(t.estado.semEfeito)).toBeInTheDocument();
    expect(held.queryByRole('button')).not.toBeInTheDocument();
    const money = within(line(chaves.commission_enabled.titulo));
    expect(money.queryByRole('button')).not.toBeInTheDocument();
    expect(money.getByRole('link')).toHaveAttribute('href', '/admin/configuracoes');
  });

  it('turns a switch on after a confirmation and reads everything again', async () => {
    await open();
    const title = chaves.notify_failover_enabled.titulo;
    await user.click(screen.getByRole('button', { name: t.ligar(title) }));
    expect(callsOf('admin_set_setting')).toHaveLength(0);
    await user.click(within(screen.getByRole('form', { name: t.ligar(title) })).getByRole('button', { name: t.confirmarLigar }));
    await waitFor(() => expect(callsOf('admin_switchboard')).toHaveLength(2));
    expect(callsOf('admin_set_setting').map(c => c.args)).toEqual([{ p_key: 'notify_failover_enabled', p_value: true }]);
  });

  it('asks for the words about the lawyer where the answer is needed first', async () => {
    await open();
    const title = chaves.device_push_enabled.titulo;
    await user.click(screen.getByRole('button', { name: t.ligar(title) }));
    const form = within(screen.getByRole('form', { name: t.ligar(title) }));
    await user.click(form.getByRole('button', { name: t.confirmarLigar }));
    expect(callsOf('admin_set_setting')).toHaveLength(0);
    await user.type(form.getByRole('textbox'), chaves.device_push_enabled.frase!);
    await user.click(form.getByRole('button', { name: t.confirmarLigar }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(1));
  });

  it('offers no way to turn on the kept payment, and says why (DD257)', async () => {
    await open();
    const kept = within(line(chaves.escrow_enabled.titulo));
    expect(kept.getByText(t.estado.desligada)).toBeInTheDocument();
    expect(kept.getByText(/o banco dos pagamentos respondeu que não autoriza este uso/)).toBeInTheDocument();
    expect(kept.queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens the receiving accounts only with the words about the cost (DD258)', async () => {
    resetWorld({ tables: { admin_switchboard: [board({ settings: [row('receiving_accounts_enabled', false)] })] } });
    await open();
    const { titulo, cuidado, frase } = chaves.receiving_accounts_enabled;
    await user.click(screen.getByRole('button', { name: t.ligar(titulo) }));
    const form = within(screen.getByRole('form', { name: t.ligar(titulo) }));
    expect(form.getByText(cuidado!)).toBeInTheDocument();
    await user.click(form.getByRole('button', { name: t.confirmarLigar }));
    expect(callsOf('admin_set_setting')).toHaveLength(0);
    await user.type(form.getByRole('textbox'), frase!);
    await user.click(form.getByRole('button', { name: t.confirmarLigar }));
    await waitFor(() => expect(callsOf('admin_set_setting').map(c => c.args)).toEqual([{ p_key: 'receiving_accounts_enabled', p_value: true }]));
  });

  it('changes one address help and the review days without touching the rest', async () => {
    await open();
    await user.click(screen.getByRole('button', { name: t.desligar(t.ajudasEndereco.reverse) }));
    await user.click(screen.getByRole('button', { name: t.confirmarDesligar }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(1));
    await user.click(within(line(chaves.provider_review_sla_days.titulo)).getByRole('button', { name: /3 dias úteis/ }));
    await user.click(screen.getByRole('button', { name: '5 dias úteis' }));
    await user.click(screen.getByRole('button', { name: t.confirmar }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(2));
    expect(callsOf('admin_set_setting').map(c => c.args)).toEqual([
      { p_key: 'ride_address', p_value: { autosearch: false, reverse: false, guest: false } },
      { p_key: 'provider_review_sla_days', p_value: 5 },
    ]);
  });

  it('keeps each address help when all are turned off in a row, on a slow network', async () => {
    const setting = row('ride_address', { autosearch: true, reverse: true, guest: true });
    resetWorld({ tables: { admin_switchboard: [board({ settings: [setting] })] } });
    const { admin_switchboard: read, admin_set_setting: write } = fake.rpcs;
    const slowly = <T,>(answer: () => T) => new Promise(done => setTimeout(() => done(structuredClone(answer())), 20)) as never;
    fake.rpcs.admin_switchboard = args => slowly(() => read(args));
    fake.rpcs.admin_set_setting = args => slowly(() => {
      setting.value = args?.p_value;
      return write(args);
    });
    await open();
    for (const name of Object.values(t.ajudasEndereco)) await user.click(screen.getByRole('button', { name: t.desligar(name) }));
    for (const button of screen.getAllByRole('button', { name: t.confirmarDesligar })) fireEvent.click(button);
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(3));
    await waitFor(() => expect(setting.value).toEqual({ autosearch: false, reverse: false, guest: false }));
    await waitFor(() => expect(screen.queryByRole('button', { name: t.confirmarDesligar })).not.toBeInTheDocument());
  });

  it('opens the assistant for part of the accounts, with the spending and the ceiling in money (plan FD-14)', async () => {
    resetWorld({ tables: {
      admin_switchboard: [board({ settings: [row('request_assist_enabled', false), row('ai_pilot_percent', 7), row('ai_pilot_daily_usd_micros', 500_000)] })],
      admin_ai_usage: [{ calls: 12, spent_usd_micros: 132_000, limit_usd_micros: 500_000 }],
    } });
    await open();
    const group = within(screen.getByRole('region', { name: t.grupos.ia }));
    expect(await group.findByText(/US\$\s0,13 de US\$\s0,50, em 12 usos/)).toBeInTheDocument();
    expect(group.getByText(t.ia(2))).toBeInTheDocument();
    await user.click(within(line(chaves.ai_pilot_percent.titulo)).getByRole('button', { name: /7 em cada 100/ }));
    await user.click(screen.getByRole('button', { name: t.contas(25) }));
    await user.click(screen.getByRole('button', { name: t.confirmar }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(1));
    await user.click(screen.getByRole('radio', { name: /US\$\s1,00 por dia/ }));
    await user.click(screen.getByRole('button', { name: t.confirmar }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(2));
    expect(callsOf('admin_set_setting').map(c => c.args)).toEqual([
      { p_key: 'ai_pilot_percent', p_value: 25 }, { p_key: 'ai_pilot_daily_usd_micros', p_value: 1_000_000 },
    ]);
    // Turning it on asks for the words about the lawyer
    await user.click(screen.getByRole('button', { name: t.ligar(chaves.request_assist_enabled.titulo) }));
    await user.click(screen.getByRole('button', { name: t.confirmarLigar }));
    expect(callsOf('admin_set_setting')).toHaveLength(2);
  });

  it('explains a refusal of the database', async () => {
    await open();
    fake.rpcs.admin_set_setting = () => ({ data: null, error: { code: '23514', message: 'setting_without_effect', details: null } });
    const title = chaves.notify_failover_enabled.titulo;
    await user.click(screen.getByRole('button', { name: t.ligar(title) }));
    await user.click(screen.getByRole('button', { name: t.confirmarLigar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta chave ainda não tem efeito no sistema.');
  });

  it('warns at the top of Hoje and Painel only about what ends in 30 days or less', async () => {
    for (const path of ['/admin', '/admin/painel']) {
      const view = renderAdmin(path);
      const notice = within(await screen.findByRole('region', { name: validade.aviso }));
      expect(notice.getByText(/Grupo de teste da IA: Faltam 7 dias \(29\/12\/2026\)/)).toBeInTheDocument();
      expect(notice.queryByText(/Seguro das corridas/)).not.toBeInTheDocument();
      expect(notice.getByRole('link', { name: validade.ver })).toHaveAttribute('href', '/admin/ligado#validades');
      view.unmount();
    }
  });
});
