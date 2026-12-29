// Notification templates and provider payloads.
//
// Sources consulted (2026-10-19):
//   WhatsApp Cloud API template messages:
//     https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview.md
//     POST https://graph.facebook.com/{version}/{phone-number-id}/messages, Authorization: Bearer
//   Graph API versions (v26.0, 2026-07-29): https://developers.facebook.com/docs/graph-api/changelog
//   Resend: https://resend.com/docs/api-reference/emails/send-email
//     POST https://api.resend.com/emails, Authorization: Bearer, Idempotency-Key header

import { formatDateTimeBR } from './dates.ts';
import { formatBRL } from './money.ts';
import { normalizePhoneBR } from './validate.ts';
import type { NotificationChannel, NotificationStatus } from './types.ts';

export const DEFAULT_GRAPH_VERSION = 'v26.0';
export const WHATSAPP_LANGUAGE = 'pt_BR';
export const RESEND_URL = 'https://api.resend.com/emails';

export type TemplateName =
  | 'atualizacao_corrida'
  | 'agendamento_solicitado'
  | 'proposta_recebida'
  | 'atendimento_confirmado'
  | 'atendimento_cancelado'
  | 'confirmar_servico'
  | 'lembrete_atendimento'
  | 'pagamento_recebido'
  | 'orcamento_respondido'
  | 'plantao_oferecido'
  | 'shift_canceled_by_deletion'
  | 'booking_canceled_by_deletion'
  | 'pedido_novo'
  | 'chamado_agora'
  | 'alerta_operacional'
  | 'cadastro_aprovado'
  | 'cadastro_pendencia'
  | 'cadastro_recusado'
  | 'ocupacao_liberada'
  | 'pedido_expirado'
  | 'corrida_aceita'
  | 'corrida_chegou'
  | 'corrida_concluida'
  | 'motorista_aprovado'
  | 'motorista_pendencia';

interface TemplateSpec {
  /** Ordered keys of `notifications.params`; they fill {{1}}, {{2}}, ... */
  params: string[];
  subject: string;
  /** Plain-text body; `{key}` is replaced by the formatted param. */
  body: string;
}

// The WhatsApp templates must be approved in WhatsApp Manager with the same
// name, language pt_BR and the same number of body variables, in this order.
export const TEMPLATES: Record<TemplateName, TemplateSpec> = {
  atualizacao_corrida: {params: [],subject: 'Atualização da corrida',body:'Há uma atualização em sua viagem. Abra o WorkEasy para consultar o trecho e as alternativas.'},
  corrida_aceita: {
    params: [],
    subject: 'Um motorista aceitou',
    body: 'Um motorista aceitou a sua corrida. Abra o WorkEasy para ver quem vem, a placa e o seu código de embarque.',
  },
  corrida_chegou: {
    params: [],
    subject: 'Seu motorista chegou',
    body: 'Seu motorista chegou ao ponto de embarque. Abra o WorkEasy para conferir a placa e o seu código.',
  },
  corrida_concluida: {
    params: [],
    subject: 'Sua corrida terminou',
    body: 'Sua corrida terminou. Abra o WorkEasy para ver o valor e o recibo.',
  },
  proposta_recebida: {
    params: ['provider_name', 'occupation_name', 'price_cents'],
    // The WhatsApp template of this name keeps the words approved by Meta (docs/operacao/05-templates-whatsapp.md)
    subject: 'Você recebeu uma resposta',
    body: '{provider_name} respondeu ao seu pedido de {occupation_name}. O preço é {price_cents}. Abra o WorkEasy para ver e escolher.',
  },
  atendimento_confirmado: {
    params: ['occupation_name', 'starts_at', 'other_party_name'],
    subject: 'Atendimento confirmado',
    body: 'O atendimento de {occupation_name} em {starts_at} com {other_party_name} foi confirmado. Os detalhes estão no WorkEasy.',
  },
  // To who did not cancel. The reason is free text, so it stays in the app.
  atendimento_cancelado: {
    params: ['occupation_name', 'starts_at'],
    subject: 'Atendimento cancelado',
    body: 'O atendimento de {occupation_name} em {starts_at} foi cancelado. Abra o WorkEasy para ver os detalhes.',
  },
  // DD240. To the client, when the job is marked as done and the payment waits for the answer, and again 2 days before
  // it leaves without one.
  confirmar_servico: {
    params: ['occupation_name', 'release_at'],
    subject: 'O serviço foi feito?',
    body: 'O serviço de {occupation_name} foi marcado como feito. Abra o WorkEasy e confirme, ou conte um problema até {release_at}. Sem resposta sua, o pagamento vai para o profissional.',
  },
  lembrete_atendimento: {
    params: ['occupation_name', 'starts_at', 'other_party_name'],
    subject: 'Lembrete de atendimento',
    body: 'Lembrete: atendimento de {occupation_name} em {starts_at} com {other_party_name}.',
  },
  pagamento_recebido: {
    params: ['amount_cents', 'client_name'],
    subject: 'Pagamento recebido',
    body: 'O pagamento de {amount_cents} de {client_name} foi recebido pelo Asaas. Os detalhes estão no WorkEasy.',
  },
  agendamento_solicitado: {
    params: ['starts_at'],
    subject: 'Solicitação de agendamento',
    body: 'Há uma solicitação de agendamento para {starts_at}. Abra o WorkEasy para aceitar ou recusar.',
  },
  orcamento_respondido: {
    // The quote title is free text typed by the client, so it stays out of the message.
    params: ['response'],
    subject: 'Orçamento respondido',
    body: 'Um orçamento seu foi {response} pelo cliente. Abra o WorkEasy para ver os detalhes.',
  },
  plantao_oferecido: {
    params: ['starts_at', 'neighborhood_name'],
    subject: 'Plantão oferecido',
    body: 'Há um plantão oferecido para você em {starts_at}, em {neighborhood_name}. Abra o WorkEasy para aceitar ou recusar.',
  },
  // Sent when the other party's account is deleted: no values to fill in.
  shift_canceled_by_deletion: {
    params: [],
    subject: 'Plantão cancelado',
    body: 'Um plantão com você foi cancelado porque a conta da outra parte foi excluída.',
  },
  booking_canceled_by_deletion: {
    params: [],
    subject: 'Reserva cancelada',
    body: 'Uma reserva com você foi cancelada porque a conta da outra parte foi excluída.',
  },
  // To a provider that can answer the request. The description is free text typed by the client, so it stays out.
  pedido_novo: {
    params: ['occupation_name', 'neighborhood_name'],
    subject: 'Novo pedido na sua região',
    body: 'Há um pedido novo de {occupation_name} em {neighborhood_name}. Abra o WorkEasy para ver e enviar a sua proposta.',
  },
  // SC-12. To each provider called for an urgent request; the call lasts 5 minutes, so the text says it may be over.
  chamado_agora: {
    params: ['occupation_name', 'neighborhood_name'],
    subject: 'Chamado para agora',
    body: 'Alguém precisa agora de {occupation_name} em {neighborhood_name}. O primeiro que aceitar fica com o serviço. Abra o WorkEasy para ver se ainda está aberto.',
  },
  // To the administrators only, by e-mail (private.ops_watch). The texts are fixed in the database and carry no personal data.
  alerta_operacional: {
    params: ['assunto', 'detalhe'],
    subject: 'Alerta operacional do WorkEasy',
    body: 'Alerta do WorkEasy: {assunto}. {detalhe}',
  },
  // FD-09. The texts state what happened and where to look, and promise no date, result or channel.
  // The admin's reason (free text) stays out: it is read in the app, on the registration screen.
  cadastro_aprovado: {
    params: [],
    subject: 'Cadastro aprovado',
    body: 'Seu cadastro de profissional no WorkEasy foi aprovado. Abra o WorkEasy para ver o que já está liberado e o que ainda falta.',
  },
  cadastro_pendencia: {
    params: [],
    subject: 'Pendência no cadastro',
    body: 'Há uma pendência no seu cadastro de profissional no WorkEasy. Abra o WorkEasy para ver o que precisa ser corrigido.',
  },
  cadastro_recusado: {
    params: [],
    subject: 'Cadastro não aprovado',
    body: 'Seu cadastro de profissional no WorkEasy não foi aprovado nesta análise. Abra o WorkEasy para ver a situação do cadastro.',
  },
  // QT-05. The occupation and the registration are approved. It does not say requests will come: that also depends on the area served.
  ocupacao_liberada: {
    params: ['occupation_name'],
    subject: 'Ocupação liberada',
    body: 'Sua ocupação de {occupation_name} foi liberada no WorkEasy. Abra o WorkEasy para ver os pedidos da sua região.',
  },
  // DM-11. The result of the driver's registration; the reason is read in the app.
  motorista_aprovado: {
    params: [],
    subject: 'Cadastro de motorista aprovado',
    body: 'Seu cadastro de motorista no WorkEasy foi aprovado. Abra o WorkEasy para ficar online.',
  },
  motorista_pendencia: {
    params: [],
    subject: 'Pendência no cadastro de motorista',
    body: 'Há uma pendência no seu cadastro de motorista no WorkEasy. Abra o WorkEasy para ver o que precisa ser enviado de novo.',
  },
  // To the client, when the request reached its deadline (private.expire_stale). The description stays out.
  pedido_expirado: {
    params: ['occupation_name'],
    subject: 'Pedido encerrado',
    body: 'Seu pedido de {occupation_name} chegou ao fim do prazo e foi encerrado. Se ainda precisar, abra o WorkEasy para fazer um novo pedido.',
  },
};

export class TemplateError extends Error {}

export function isTemplateName(name: string): name is TemplateName {
  return Object.hasOwn(TEMPLATES, name);
}

// ---------------------------------------------------------------------------
// Direct link (FD-09): the in-app path of the item a notice is about
// ---------------------------------------------------------------------------

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * The closed list of paths a notice may open. The same list is a check on notifications.route
 * (migration 20261222310001) and private.notification_route mirrors routeFor below.
 */
export const NOTIFICATION_ROUTES: readonly RegExp[] = [
  new RegExp(`^/pedidos/${UUID}$`),
  new RegExp(`^/atendimentos/${UUID}$`),
  new RegExp(`^/pro/pedidos(\\?pedido=${UUID})?$`),
  /^\/pro\/cadastro$/,
  /^\/corridas$/,
  /^\/motorista$/,
];

export const isNotificationRoute = (route: unknown): route is string =>
  typeof route === 'string' && NOTIFICATION_ROUTES.some(pattern => pattern.test(route));

const idParam = (params: unknown, key: string): string | null => {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return null;
  const value = (params as Record<string, unknown>)[key];
  return typeof value === 'string' && new RegExp(`^${UUID}$`).test(value.toLowerCase()) ? value.toLowerCase() : null;
};

const ROUTE_OF: Partial<Record<TemplateName, (params: unknown) => string | null>> = {
  proposta_recebida: params => (idParam(params, 'request_id') ? `/pedidos/${idParam(params, 'request_id')}` : null),
  pedido_expirado: params => (idParam(params, 'request_id') ? `/pedidos/${idParam(params, 'request_id')}` : null),
  atendimento_confirmado: params => (idParam(params, 'booking_id') ? `/atendimentos/${idParam(params, 'booking_id')}` : null),
  atendimento_cancelado: params => (idParam(params, 'booking_id') ? `/atendimentos/${idParam(params, 'booking_id')}` : null),
  confirmar_servico: params => (idParam(params, 'booking_id') ? `/atendimentos/${idParam(params, 'booking_id')}` : null),
  lembrete_atendimento: params => (idParam(params, 'booking_id') ? `/atendimentos/${idParam(params, 'booking_id')}` : null),
  agendamento_solicitado: params => (idParam(params, 'booking_id') ? `/atendimentos/${idParam(params, 'booking_id')}` : null),
  pagamento_recebido: params => (idParam(params, 'booking_id') ? `/atendimentos/${idParam(params, 'booking_id')}` : null),
  pedido_novo: params => (idParam(params, 'request_id') ? `/pro/pedidos?pedido=${idParam(params, 'request_id')}` : '/pro/pedidos'),
  ocupacao_liberada: () => '/pro/pedidos',
  chamado_agora: () => '/pro/pedidos',
  cadastro_aprovado: () => '/pro/cadastro',
  cadastro_pendencia: () => '/pro/cadastro',
  cadastro_recusado: () => '/pro/cadastro',
  atualizacao_corrida: () => '/corridas',
  corrida_aceita: () => '/corridas',
  corrida_chegou: () => '/corridas',
  corrida_concluida: () => '/corridas',
  motorista_aprovado: () => '/motorista',
  motorista_pendencia: () => '/motorista',
};

/** The path a notice opens, or null when it opens the site itself. Never a path outside NOTIFICATION_ROUTES. */
export function routeFor(template: string, params: unknown): string | null {
  if (!isTemplateName(template)) return null;
  const route = ROUTE_OF[template]?.(params) ?? null;
  return isNotificationRoute(route) ? route : null;
}

/** Site address plus the path, or the site address alone (no path, or a path outside the list). */
export function linkFor(siteUrl: string, route: string | null | undefined): string {
  return isNotificationRoute(route) ? `${siteUrl.replace(/\/+$/, '')}${route}` : siteUrl;
}

/** `*_cents` -> BRL, `*_at` -> São Paulo date and time, booleans for quote answers. */
export function formatParam(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') throw new TemplateError(`missing param ${key}`);
  if (key.endsWith('_cents')) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new TemplateError(`${key} must be integer cents`);
    return formatBRL(value);
  }
  if (key.endsWith('_at')) {
    try {
      return formatDateTimeBR(String(value));
    } catch {
      // Not retryable: the same row would fail on every attempt
      throw new TemplateError(`${key} is not a valid date`);
    }
  }
  if (key === 'response' && typeof value === 'boolean') return value ? 'aceito' : 'recusado';
  if (key === 'response' && (value === 'accepted' || value === 'declined')) {
    return value === 'accepted' ? 'aceito' : 'recusado';
  }
  // WhatsApp rejects newlines, tabs and 4+ spaces in body parameters
  return String(value).replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, 300);
}

/**
 * Template keys under another name in notifications.params, as the database
 * triggers write them (orcamento_respondido: title, status).
 */
const PARAM_ALIASES: Partial<Record<TemplateName, Record<string, string>>> = {
  orcamento_respondido: { response: 'status' },
};

const present = (value: unknown) => value !== null && value !== undefined && value !== '';

/**
 * `params` as the triggers stored them, completed with the looked-up `context`
 * (see notification-context.ts), keyed by the template's own names. A value
 * already in `params` under the template's name wins. Arrays pass through.
 */
export function resolveParams(template: TemplateName, params: unknown, context: Record<string, unknown> = {}): unknown {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return params;
  const record = params as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of TEMPLATES[template].params) {
    const alias = PARAM_ALIASES[template]?.[key];
    const candidates = [record[key], alias ? record[alias] : undefined, context[key]];
    out[key] = candidates.find(present);
  }
  return out;
}

/** Ordered, formatted values for a template. `params` may be an object (by spec keys) or an array. */
export function templateValues(template: TemplateName, params: unknown): string[] {
  const spec = TEMPLATES[template];
  if (Array.isArray(params)) {
    if (params.length !== spec.params.length) throw new TemplateError(`${template} expects ${spec.params.length} params`);
    return params.map((value, i) => formatParam(spec.params[i], value));
  }
  if (!params || typeof params !== 'object') throw new TemplateError('params must be an object or an array');
  const record = params as Record<string, unknown>;
  return spec.params.map(key => formatParam(key, record[key]));
}

type WhatsAppComponent =
  | { type: 'body'; parameters: Array<{ type: 'text'; text: string }> }
  | { type: 'button'; sub_type: 'url'; index: '0'; parameters: Array<{ type: 'text'; text: string }> };

export interface WhatsAppTemplateMessage {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: { code: string };
    components: WhatsAppComponent[];
  };
}

/**
 * Templates approved by Meta with a URL button (`https://<site>/{{1}}`, docs/operacao/05-templates-whatsapp.md,
 * section 4.9). A button sent for a template approved without one is refused by Meta, so a name goes in here
 * only after the owner sees it APPROVED with the button. Pending approval: empty.
 */
export const WHATSAPP_URL_BUTTON_TEMPLATES: ReadonlySet<TemplateName> = new Set<TemplateName>();

export function buildWhatsAppTemplate(input: {
  to: string;
  template: TemplateName;
  params: unknown;
  /** In-app path for the URL button; used only for a template in `buttonTemplates`. */
  route?: string | null;
  buttonTemplates?: ReadonlySet<TemplateName>;
}): WhatsAppTemplateMessage {
  const to = normalizePhoneBR(input.to);
  if (!to) throw new TemplateError('invalid phone');
  const values = templateValues(input.template, input.params);
  const components: WhatsAppComponent[] = values.length
    ? [{ type: 'body', parameters: values.map(text => ({ type: 'text', text })) }]
    : [];
  if (isNotificationRoute(input.route) && (input.buttonTemplates ?? WHATSAPP_URL_BUTTON_TEMPLATES).has(input.template)) {
    // The approved button URL ends in {{1}}: the path goes without its leading slash
    components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: input.route.slice(1) }] });
  }
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: { name: input.template, language: { code: WHATSAPP_LANGUAGE }, components },
  };
}

export function whatsAppUrl(phoneNumberId: string, graphVersion = DEFAULT_GRAPH_VERSION): string {
  if (!/^\d+$/.test(phoneNumberId)) throw new TemplateError('WHATSAPP_PHONE_NUMBER_ID must be numeric');
  if (!/^v\d+\.\d+$/.test(graphVersion)) throw new TemplateError('graph version must look like v26.0');
  return `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function renderTemplateText(template: TemplateName, params: unknown): string {
  const spec = TEMPLATES[template];
  const values = templateValues(template, params);
  return spec.params.reduce((text, key, i) => text.split(`{${key}}`).join(values[i]), spec.body);
}

export interface ResendEmail {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  tags: Array<{ name: string; value: string }>;
}

export function buildResendEmail(input: {
  from: string;
  to: string;
  template: TemplateName;
  params: unknown;
  siteUrl?: string;
  /** In-app path of the item (FD-09); the link goes to siteUrl plus this path. Outside the closed list: siteUrl. */
  route?: string | null;
}): ResendEmail {
  const to = input.to.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new TemplateError('invalid email');
  const spec = TEMPLATES[input.template];
  const message = renderTemplateText(input.template, input.params);
  const footer = 'Você recebe esta mensagem porque tem uma conta no WorkEasy.';
  const url = input.siteUrl ? linkFor(input.siteUrl, input.route) : null;
  const link = url ? `\n\n${url}` : '';
  const linkHtml = url
    ? `<p><a href="${escapeHtml(url)}">Abrir o WorkEasy</a></p>`
    : '';
  return {
    from: input.from,
    to: [to],
    subject: spec.subject,
    text: `${message}${link}\n\n${footer}`,
    html: `<p>${escapeHtml(message)}</p>${linkHtml}<p style="color:#6b7280;font-size:12px">${escapeHtml(footer)}</p>`,
    tags: [{ name: 'template', value: input.template }],
  };
}

export interface NotificationRow {
  id: string;
  user_id: string | null;
  phone: string | null;
  email: string | null;
  channel: NotificationChannel;
  template: string;
  params: unknown;
  attempts: number | null;
  /** Channels still to try, in order (FD-09). Empty or absent: no fallback, as before. */
  next_channels?: NotificationChannel[] | null;
  /** In-app path of the item (FD-09); null for a row queued with the switch off. */
  route?: string | null;
}

export type SendOutcome =
  | { kind: 'sent' }
  | { kind: 'skipped'; reason: string }
  | { kind: 'error'; reason: string; retryable: boolean };

export const MAX_ATTEMPTS = 5;

export interface NotificationUpdate {
  status: NotificationStatus;
  attempts: number;
  error: string | null;
  sent_at?: string;
  scheduled_for?: string;
  /** Channel that delivered, failed or is to be retried, when the run moved on from the claimed one (FD-09). */
  channel?: NotificationChannel;
  next_channels?: NotificationChannel[];
}

/**
 * Row update after one delivery attempt; retryable errors back off 1, 4, 9, 16
 * minutes. `claimedAttempts` is `attempts` as claim_notifications returns it:
 * the claim already counted this attempt, so it is not incremented again.
 */
export function nextNotificationState(outcome: SendOutcome, claimedAttempts: number | null, now: Date): NotificationUpdate {
  const attempts = Math.max(1, claimedAttempts ?? 1);
  if (outcome.kind === 'sent') return { status: 'sent', attempts, error: null, sent_at: now.toISOString() };
  if (outcome.kind === 'skipped') return { status: 'skipped', attempts, error: outcome.reason };
  if (outcome.retryable && attempts < MAX_ATTEMPTS) {
    return {
      status: 'queued',
      attempts,
      error: outcome.reason,
      scheduled_for: new Date(now.getTime() + attempts * attempts * 60_000).toISOString(),
    };
  }
  return { status: 'failed', attempts, error: outcome.reason };
}

/** Back to the queue untouched (not sent, not counted as an attempt) when the run ran out of time. */
export function releaseNotification(claimedAttempts: number | null): NotificationUpdate {
  return { status: 'queued', attempts: Math.max(0, (claimedAttempts ?? 1) - 1), error: null };
}

/** 429 and 5xx are worth retrying; other 4xx are not. */
export const isRetryableStatus = (status: number) => status === 429 || status >= 500;
