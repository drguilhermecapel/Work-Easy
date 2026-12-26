// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildResendEmail, buildWhatsAppTemplate, formatParam, nextNotificationState, type NotificationRow, type NotificationUpdate, releaseNotification,
  renderTemplateText, TEMPLATES, TemplateError, templateValues, whatsAppUrl,
} from '../../supabase/functions/_shared/notifications.ts';
import { handler as dispatch, type NotifyDeps } from '../../supabase/functions/notify-dispatch/handler.ts';
import { baseDeps, fakeFetch, FIXED_NOW, post, read } from './helpers.ts';

describe('WhatsApp template payload', () => {
  it('builds the Cloud API template message with ordered body parameters', () => {
    const message = buildWhatsAppTemplate({
      to: '(11) 98765-4321',
      template: 'proposta_recebida',
      params: { provider_name: 'Ana', occupation_name: 'Eletricista', price_cents: 15000 },
    });
    expect(message).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '5511987654321',
      type: 'template',
      template: {
        name: 'proposta_recebida',
        language: { code: 'pt_BR' },
        components: [{
          type: 'body',
          parameters: [
            { type: 'text', text: 'Ana' },
            { type: 'text', text: 'Eletricista' },
            { type: 'text', text: 'R$ 150,00' },
          ],
        }],
      },
    });
  });

  it('formats dates in São Paulo time and accepts positional params', () => {
    const message = buildWhatsAppTemplate({
      to: '5511987654321',
      template: 'lembrete_atendimento',
      params: ['Diarista', '2026-10-20T13:00:00Z', 'Carlos'],
    });
    expect(message.template.components[0].parameters.map(p => p.text)).toEqual(['Diarista', '20/10/2026 às 10:00', 'Carlos']);
  });

  it('rejects missing params, wrong arity and bad phones', () => {
    expect(() => buildWhatsAppTemplate({ to: '11987654321', template: 'pagamento_recebido', params: { amount_cents: 100 } }))
      .toThrow(TemplateError);
    expect(() => templateValues('pagamento_recebido', [100])).toThrow(TemplateError);
    expect(() => templateValues('pagamento_recebido', 'x')).toThrow(TemplateError);
    expect(() => buildWhatsAppTemplate({ to: '123', template: 'pagamento_recebido', params: [100, 'Ana'] })).toThrow(TemplateError);
    expect(() => formatParam('price_cents', 10.5)).toThrow(TemplateError);
  });

  it('strips characters WhatsApp rejects in parameters', () => {
    expect(formatParam('client_name', 'Ana\n\tMaria     Souza')).toBe('Ana Maria   Souza');
    expect(formatParam('response', true)).toBe('aceito');
    expect(formatParam('response', 'declined')).toBe('recusado');
  });

  it('builds the versioned Graph URL and validates its parts', () => {
    expect(whatsAppUrl('123456789')).toBe('https://graph.facebook.com/v26.0/123456789/messages');
    expect(whatsAppUrl('1', 'v25.0')).toBe('https://graph.facebook.com/v25.0/1/messages');
    expect(() => whatsAppUrl('abc')).toThrow(TemplateError);
    expect(() => whatsAppUrl('1', '26')).toThrow(TemplateError);
  });

  it('has text for every contract template', () => {
    expect(Object.keys(TEMPLATES).sort()).toEqual([
      'agendamento_solicitado', 'alerta_operacional', 'atendimento_cancelado', 'atendimento_confirmado', 'atualizacao_corrida', 'booking_canceled_by_deletion',
      'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'chamado_agora', 'confirmar_servico', 'corrida_aceita', 'corrida_chegou', 'corrida_concluida', 'lembrete_atendimento',
      'motorista_aprovado', 'motorista_pendencia', 'ocupacao_liberada',
      'orcamento_respondido', 'pagamento_recebido', 'pedido_expirado', 'pedido_novo', 'plantao_oferecido', 'proposta_recebida', 'shift_canceled_by_deletion',
    ]);
    for (const [name, spec] of Object.entries(TEMPLATES)) {
      for (const key of spec.params) expect(spec.body, `${name}.${key}`).toContain(`{${key}}`);
    }
  });

  it('tells the client until when a kept payment waits (DD240)', () => {
    expect(TEMPLATES.confirmar_servico.params).toEqual(['occupation_name', 'release_at']);
    expect(renderTemplateText('confirmar_servico', { occupation_name: 'Diarista', release_at: '2030-01-22T17:00:00Z' })).toMatch(/até 22\/01\/2030.*14:00.*Sem resposta sua, o pagamento vai para o profissional\./);
  });

  it('writes the operations alert for the administrators from the two fixed texts', () => {
    expect(renderTemplateText('alerta_operacional', { assunto: 'Site do WorkEasy fora do ar', detalhe: 'Duas verificações falharam.' })).toBe(
      'Alerta do WorkEasy: Site do WorkEasy fora do ar. Duas verificações falharam.',
    );
    expect(TEMPLATES.alerta_operacional.params).toEqual(['assunto', 'detalhe']);
  });

  it('tells a provider of a new request without quoting what the client wrote', () => {
    expect(renderTemplateText('pedido_novo', { occupation_name: 'Diarista', neighborhood_name: 'Moema' })).toBe(
      'Há um pedido novo de Diarista em Moema. Abra o WorkEasy para ver e enviar a sua proposta.',
    );
    expect(TEMPLATES.pedido_novo.params).toEqual(['occupation_name', 'neighborhood_name']);
  });

  it('tells the other party of a canceled booking, without the reason', () => {
    expect(renderTemplateText('atendimento_cancelado', { occupation_name: 'Diarista', starts_at: '2026-10-28T17:30:00Z' })).toBe(
      'O atendimento de Diarista em 28/10/2026 às 14:30 foi cancelado. Abra o WorkEasy para ver os detalhes.',
    );
    expect(TEMPLATES.atendimento_cancelado.params).toEqual(['occupation_name', 'starts_at']);
  });

  it('tells a provider that an occupation was released', () => {
    const params = { occupation_name: 'Diarista' };
    expect(renderTemplateText('ocupacao_liberada', params)).toBe(
      'Sua ocupação de Diarista foi liberada no WorkEasy. Abra o WorkEasy para ver os pedidos da sua região.',
    );
    const message = buildWhatsAppTemplate({ to: '5511987654321', template: 'ocupacao_liberada', params });
    expect(message.template.components[0].parameters.map(p => p.text)).toEqual(['Diarista']);
    const email = buildResendEmail({ from: 'a@b.co', to: 'c@d.co', template: 'ocupacao_liberada', params, siteUrl: 'https://workeasy.com.br', route: '/pro/pedidos' });
    expect(email.subject).toBe('Ocupação liberada');
    expect(email.text).toContain('https://workeasy.com.br/pro/pedidos');
  });

  it('has the account-deletion texts for the people left with a canceled shift or booking', () => {
    expect(renderTemplateText('shift_canceled_by_deletion', {})).toBe(
      'Um plantão com você foi cancelado porque a conta da outra parte foi excluída.',
    );
    expect(renderTemplateText('booking_canceled_by_deletion', {})).toBe(
      'Uma reserva com você foi cancelada porque a conta da outra parte foi excluída.',
    );
  });
});

describe('Resend email', () => {
  it('builds subject, text and escaped HTML', () => {
    const email = buildResendEmail({
      from: 'WorkEasy <avisos@workeasy.com.br>',
      to: ' prestador@example.com ',
      template: 'orcamento_respondido',
      params: { quote_title: 'Pintura <sala>', response: 'accepted' },
      siteUrl: 'https://workeasy.com.br',
    });
    expect(email.to).toEqual(['prestador@example.com']);
    expect(email.subject).toBe('Orçamento respondido');
    // The client's free text (the quote title) never reaches the message.
    expect(email.text).toContain('Um orçamento seu foi aceito pelo cliente.');
    expect(email.text).not.toContain('Pintura');
    expect(email.text).toContain('https://workeasy.com.br');
    expect(email.html).not.toContain('Pintura');
    expect(email.html).not.toContain('<sala>');
    expect(email.tags).toEqual([{ name: 'template', value: 'orcamento_respondido' }]);
  });

  it('rejects invalid recipients', () => {
    expect(() => buildResendEmail({ from: 'a@b.co', to: 'nope', template: 'pagamento_recebido', params: [1, 'x'] }))
      .toThrow(TemplateError);
  });

  it('renders the same text used by both channels', () => {
    expect(renderTemplateText('pagamento_recebido', { amount_cents: 123456, client_name: 'Ana' }))
      .toBe('O pagamento de R$ 1.234,56 de Ana foi recebido pelo Asaas. Os detalhes estão no WorkEasy.');
  });
});

describe('nextNotificationState', () => {
  const now = new Date('2026-10-19T12:00:00Z');

  it('marks sent and skipped', () => {
    expect(nextNotificationState({ kind: 'sent' }, 1, now)).toEqual({
      status: 'sent', attempts: 1, error: null, sent_at: '2026-10-19T12:00:00.000Z',
    });
    expect(nextNotificationState({ kind: 'skipped', reason: 'whatsapp_not_configured' }, null, now)).toEqual({
      status: 'skipped', attempts: 1, error: 'whatsapp_not_configured',
    });
  });

  it('does not count the attempt twice: claim_notifications already incremented it', () => {
    // First delivery attempt: the claim returns attempts = 1
    expect(nextNotificationState({ kind: 'error', reason: 'http_500', retryable: true }, 1, now)).toEqual({
      status: 'queued', attempts: 1, error: 'http_500', scheduled_for: '2026-10-19T12:01:00.000Z',
    });
    // Third attempt: backs off 9 minutes and still has two attempts left
    expect(nextNotificationState({ kind: 'error', reason: 'http_500', retryable: true }, 3, now)).toMatchObject({
      status: 'queued', attempts: 3, scheduled_for: '2026-10-19T12:09:00.000Z',
    });
  });

  it('gives up after five attempts and never retries permanent errors', () => {
    expect(nextNotificationState({ kind: 'error', reason: 'http_500', retryable: true }, 4, now).status).toBe('queued');
    expect(nextNotificationState({ kind: 'error', reason: 'http_500', retryable: true }, 5, now).status).toBe('failed');
    expect(nextNotificationState({ kind: 'error', reason: 'http_400', retryable: false }, 1, now).status).toBe('failed');
  });
});

describe('releaseNotification', () => {
  it('puts an unsent row back in the queue without spending an attempt', () => {
    expect(releaseNotification(1)).toEqual({ status: 'queued', attempts: 0, error: null });
    expect(releaseNotification(3)).toEqual({ status: 'queued', attempts: 2, error: null });
    expect(releaseNotification(null)).toEqual({ status: 'queued', attempts: 0, error: null });
  });
});

describe('invalid dates in params', () => {
  it('raises a TemplateError, so the row fails once instead of being retried', () => {
    expect(() => formatParam('starts_at', 'ontem de manhã')).toThrow(TemplateError);
    expect(() => formatParam('starts_at', 'ontem de manhã')).toThrow(/starts_at/);
    expect(() => templateValues('lembrete_atendimento', ['Diarista', 'nope', 'Carlos'])).toThrow(TemplateError);
  });
});

describe('the four templates of FD-09', () => {
  it('say what happened and where to look, without a reason, a date or a promise', () => {
    expect(renderTemplateText('cadastro_aprovado', {})).toBe(
      'Seu cadastro de profissional no WorkEasy foi aprovado. Abra o WorkEasy para ver o que já está liberado e o que ainda falta.',
    );
    expect(renderTemplateText('cadastro_pendencia', {})).toBe(
      'Há uma pendência no seu cadastro de profissional no WorkEasy. Abra o WorkEasy para ver o que precisa ser corrigido.',
    );
    expect(renderTemplateText('cadastro_recusado', {})).toBe(
      'Seu cadastro de profissional no WorkEasy não foi aprovado nesta análise. Abra o WorkEasy para ver a situação do cadastro.',
    );
    expect(renderTemplateText('pedido_expirado', { occupation_name: 'Encanador' })).toBe(
      'Seu pedido de Encanador chegou ao fim do prazo e foi encerrado. Se ainda precisar, abra o WorkEasy para fazer um novo pedido.',
    );
    expect(TEMPLATES.pedido_expirado.params).toEqual(['occupation_name']);
    for (const name of ['cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado'] as const) expect(TEMPLATES[name].params).toEqual([]);
  });
});

describe('notify-dispatch: channel order (FD-09)', () => {
  const CRON = 'cron-secret-value';
  const call = () => post('notify-dispatch', {}, { 'x-cron-secret': CRON });
  const WA = { token: 'wa', phoneNumberId: '1', graphVersion: 'v26.0' };
  const MAIL = { resendApiKey: 're_key', from: 'WorkEasy <avisos@workeasy.com.br>' };
  const NONE_WA = { token: undefined, phoneNumberId: undefined, graphVersion: 'v26.0' };
  const NONE_MAIL = { resendApiKey: undefined, from: undefined };
  const BOOKING = '33333333-3333-4333-8333-333333333333';

  // As private.notify writes it with notify_failover_enabled on
  const row = (over: Partial<NotificationRow> = {}): NotificationRow => ({
    id: 'n1', user_id: '7a1b2c3d-0000-4000-8000-000000000001', phone: '11987654321', email: 'a@example.com', channel: 'whatsapp',
    next_channels: ['email'], route: `/atendimentos/${BOOKING}`, template: 'pagamento_recebido',
    params: { amount_cents: 15000, client_name: 'Ana', booking_id: BOOKING }, attempts: 1, ...over,
  });

  async function run(rows: NotificationRow[], over: Partial<NotifyDeps>, routes: Parameters<typeof fakeFetch>[0] = {}) {
    const updates: Array<[string, NotificationUpdate]> = [];
    const { fetch, calls } = fakeFetch(routes);
    const deps: NotifyDeps = {
      ...baseDeps, cronSecret: CRON, whatsapp: NONE_WA, email: NONE_MAIL, fetch,
      store: { claim: async () => rows, update: async (id, patch) => void updates.push([id, patch]) },
      ...over,
    };
    const res = await read(await dispatch(call(), deps));
    return { updates, calls, summary: res.body.data };
  }

  it('falls to e-mail in the same run when WhatsApp has no credential, and records the channel that sent', async () => {
    const { updates, calls, summary } = await run([row()], { email: MAIL }, { 'POST /emails': { body: { id: 'email-1' } } });
    expect(summary).toMatchObject({ claimed: 1, sent: 1, skipped: 0 });
    expect(calls.map(c => c.url)).toEqual(['https://api.resend.com/emails']);
    expect(updates).toEqual([['n1', {
      status: 'sent', attempts: 1, error: null, sent_at: FIXED_NOW.toISOString(), channel: 'email', next_channels: [],
    }]]);
    // The e-mail opens the item
    expect((calls[0].body as { text: string }).text).toContain(`https://workeasy.com.br/atendimentos/${BOOKING}`);
  });

  it('falls to e-mail when the row has no phone or WhatsApp refuses for good', async () => {
    const noPhone = await run([row({ phone: null })], { whatsapp: WA, email: MAIL }, { 'POST /emails': { body: { id: 'e' } } });
    expect(noPhone.updates[0][1]).toMatchObject({ status: 'sent', channel: 'email' });
    const refused = await run([row()], { whatsapp: WA, email: MAIL }, {
      'POST /v26.0/1/messages': { status: 400, body: { error: { message: 'Template name does not exist' } } },
      'POST /emails': { body: { id: 'e' } },
    });
    expect(refused.calls.map(c => new URL(c.url).pathname)).toEqual(['/v26.0/1/messages', '/emails']);
    expect(refused.updates[0][1]).toMatchObject({ status: 'sent', channel: 'email', next_channels: [] });
  });

  it('does not change channel on a temporary failure: retried later on the same channel', async () => {
    const { updates, calls } = await run([row()], { whatsapp: WA, email: MAIL }, {
      'POST /v26.0/1/messages': { status: 503, body: {} },
      'POST /emails': { body: { id: 'e' } },
    });
    expect(calls).toHaveLength(1);
    expect(updates[0][1]).toMatchObject({ status: 'queued', error: 'http_503' });
    expect(updates[0][1].channel).toBeUndefined();
  });

  it('retries a temporary e-mail failure on e-mail, after WhatsApp was passed', async () => {
    const { updates } = await run([row()], { email: MAIL }, { 'POST /emails': { status: 500, body: {} } });
    expect(updates[0][1]).toMatchObject({ status: 'queued', channel: 'email', next_channels: [] });
  });

  it('marks skipped only when the list is over, naming every channel passed', async () => {
    const { updates, summary } = await run([row()], {});
    expect(summary).toMatchObject({ skipped: 1, sent: 0 });
    expect(updates[0][1]).toMatchObject({
      status: 'skipped', error: 'whatsapp_not_configured, email_not_configured', channel: 'email', next_channels: [],
    });
  });

  it('passes the device channel on where nothing about devices is configured', async () => {
    const { updates } = await run([row({ channel: 'push', next_channels: ['whatsapp', 'email'] })], { whatsapp: WA }, {
      'POST /v26.0/1/messages': { body: { messages: [{ id: 'wamid' }] } },
    });
    expect(updates[0][1]).toMatchObject({ status: 'sent', channel: 'whatsapp', next_channels: ['email'] });
  });

  it('never moves a row-level failure to another channel', async () => {
    const { updates, calls } = await run([row({ template: 'nao_existe' }), row({ id: 'n2', user_id: null })], { email: MAIL });
    expect(calls).toHaveLength(0);
    expect(updates.map(([id, u]) => [id, u.status, u.error, u.channel])).toEqual([
      ['n1', 'failed', 'unknown_template: nao_existe', undefined],
      ['n2', 'skipped', 'unlinked_recipient', undefined],
    ]);
  });

  it('keeps a row queued with the switch off exactly as before: one channel, no fallback, link to the site', async () => {
    const { updates, calls } = await run([row({ next_channels: [], route: null })], { email: MAIL }, { 'POST /emails': { body: { id: 'e' } } });
    expect(calls).toHaveLength(0);
    expect(updates).toEqual([['n1', { status: 'skipped', attempts: 1, error: 'whatsapp_not_configured' }]]);
    const email = await run([row({ channel: 'email', next_channels: [], route: null })], { email: MAIL }, { 'POST /emails': { body: { id: 'e' } } });
    expect((email.calls[0].body as { text: string }).text).toContain('\n\nhttps://workeasy.com.br\n\n');
  });

  it('refuses a route outside the closed list and links to the site instead', async () => {
    const { calls } = await run([row({ channel: 'email', next_channels: [], route: 'https://evil.example/x' })], { email: MAIL }, {
      'POST /emails': { body: { id: 'e' } },
    });
    expect((calls[0].body as { text: string }).text).not.toContain('evil');
  });
});
