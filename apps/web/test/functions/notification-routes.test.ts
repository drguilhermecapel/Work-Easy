// @vitest-environment node
// FD-09: the direct link of a notice. routeFor maps each template to a closed list of in-app paths; the
// e-mail links to the site plus that path, and the WhatsApp URL button carries it only once Meta approved it.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildResendEmail, buildWhatsAppTemplate, isNotificationRoute, linkFor, NOTIFICATION_ROUTES, routeFor, TEMPLATES, type TemplateName,
  WHATSAPP_URL_BUTTON_TEMPLATES,
} from '../../supabase/functions/_shared/notifications.ts';

const REQUEST = '8f3c2a10-1111-4111-8111-111111111111';
const BOOKING = '33333333-3333-4333-8333-333333333333';
const PARAMS = { request_id: REQUEST, booking_id: BOOKING };
const SITE = 'https://workeasy.ia.br';

describe('routeFor', () => {
  it('sends each template to its item, inside the closed list', () => {
    const expected: Record<TemplateName, string | null> = {
      proposta_recebida: `/pedidos/${REQUEST}`,
      pedido_expirado: `/pedidos/${REQUEST}`,
      atendimento_confirmado: `/atendimentos/${BOOKING}`,
      atendimento_cancelado: `/atendimentos/${BOOKING}`,
      confirmar_servico: `/atendimentos/${BOOKING}`,
      lembrete_atendimento: `/atendimentos/${BOOKING}`,
      agendamento_solicitado: `/atendimentos/${BOOKING}`,
      pagamento_recebido: `/atendimentos/${BOOKING}`,
      pedido_novo: `/pro/pedidos?pedido=${REQUEST}`,
      ocupacao_liberada: '/pro/pedidos',
      chamado_agora: '/pro/pedidos',
      cadastro_aprovado: '/pro/cadastro',
      cadastro_pendencia: '/pro/cadastro',
      cadastro_recusado: '/pro/cadastro',
      atualizacao_corrida: '/corridas',
      corrida_aceita: '/corridas',
      corrida_chegou: '/corridas',
      corrida_concluida: '/corridas',
      motorista_aprovado: '/motorista',
      motorista_pendencia: '/motorista',
      // No screen of the list fits these: the message opens the site itself
      orcamento_respondido: null,
      plantao_oferecido: null,
      shift_canceled_by_deletion: null,
      booking_canceled_by_deletion: null,
      alerta_operacional: null,
    };
    expect(Object.keys(expected).sort()).toEqual(Object.keys(TEMPLATES).sort());
    for (const [template, route] of Object.entries(expected)) {
      expect(routeFor(template, PARAMS), template).toBe(route);
      if (route) expect(isNotificationRoute(route), template).toBe(true);
    }
    expect(NOTIFICATION_ROUTES).toHaveLength(6);
  });

  it('refuses an id that is not a uuid, a missing id and an unknown template', () => {
    expect(routeFor('proposta_recebida', { request_id: '../admin' })).toBeNull();
    expect(routeFor('proposta_recebida', { request_id: `${REQUEST}/../../admin` })).toBeNull();
    expect(routeFor('atendimento_confirmado', {})).toBeNull();
    expect(routeFor('pagamento_recebido', { quote_id: REQUEST })).toBeNull();
    expect(routeFor('texto_livre', PARAMS)).toBeNull();
    // A new request without a usable id still opens the list (QT-09)
    expect(routeFor('pedido_novo', {})).toBe('/pro/pedidos');
    expect(routeFor('pedido_novo', { request_id: 'x&next=/admin' })).toBe('/pro/pedidos');
    expect(routeFor('proposta_recebida', [REQUEST])).toBeNull();
    // An upper-case id lands on the same lower-case path the database writes
    expect(routeFor('proposta_recebida', { request_id: REQUEST.toUpperCase() })).toBe(`/pedidos/${REQUEST}`);
  });

  it('refuses any path outside the list', () => {
    for (const route of ['/admin', '/pedidos', '/pedidos/abc', `//evil.example/pedidos/${REQUEST}`, 'https://evil.example', '/corridas/convite',
      `/pedidos/${REQUEST}?x=1`, '/pro/pedidos/', '/pro/pedidos?pedido=x', `/pro/pedidos?pedido=${REQUEST}&next=/admin`, '', null, undefined, 42]) {
      expect(isNotificationRoute(route), String(route)).toBe(false);
    }
  });

  it('is mirrored by private.notification_route in the last migration that defines it', () => {
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    const defining = readdirSync(dir).filter(name => name.endsWith('.sql')).sort()
      .map(name => readFileSync(new URL(name, dir), 'utf8'))
      .filter(sql => /create (or replace )?function private\.notification_route\(/.test(sql)).at(-1) ?? '';
    const from = defining.search(/create (or replace )?function private\.notification_route\(/);
    const body = defining.slice(from, defining.indexOf('$$;', from));
    for (const template of Object.keys(TEMPLATES)) {
      const route = routeFor(template, PARAMS);
      if (!route) {
        expect(body, template).not.toContain(`'${template}'`);
        continue;
      }
      // The template appears in the case whose result builds the same path
      const prefix = route.startsWith('/pedidos/') ? "'/pedidos/'" : route.startsWith('/atendimentos/') ? "'/atendimentos/'"
        : route.startsWith('/pro/pedidos?') ? "'/pro/pedidos?pedido='" : `'${route}'`;
      const line = body.split('when ').find(part => part.includes(`'${template}'`));
      expect(line, template).toBeDefined();
      expect(line, template).toContain(prefix);
    }
  });
});

describe('links in the messages', () => {
  it('links the e-mail to the item, and to the site when the row has no route', () => {
    const params = { amount_cents: 15000, client_name: 'Ana' };
    const direct = buildResendEmail({ from: 'a@b.co', to: 'p@example.com', template: 'pagamento_recebido', params, siteUrl: `${SITE}/`, route: `/atendimentos/${BOOKING}` });
    expect(direct.text).toContain(`${SITE}/atendimentos/${BOOKING}`);
    expect(direct.html).toContain(`href="${SITE}/atendimentos/${BOOKING}"`);
    const plain = buildResendEmail({ from: 'a@b.co', to: 'p@example.com', template: 'pagamento_recebido', params, siteUrl: SITE });
    expect(plain.text).toContain(`\n\n${SITE}\n\n`);
    const refused = buildResendEmail({ from: 'a@b.co', to: 'p@example.com', template: 'pagamento_recebido', params, siteUrl: SITE, route: 'https://evil.example' });
    expect(refused.text).not.toContain('evil');
    expect(linkFor(SITE, '/corridas')).toBe(`${SITE}/corridas`);
    expect(linkFor(SITE, '/elsewhere')).toBe(SITE);
  });

  it('adds the WhatsApp URL button only for a template approved with it (none yet)', () => {
    expect(WHATSAPP_URL_BUTTON_TEMPLATES.size).toBe(0);
    const input = { to: '11987654321', template: 'cadastro_aprovado' as const, params: {}, route: '/pro/cadastro' };
    expect(buildWhatsAppTemplate(input).template.components).toEqual([]);
    const approved = buildWhatsAppTemplate({ ...input, buttonTemplates: new Set<TemplateName>(['cadastro_aprovado']) });
    expect(approved.template.components).toEqual([
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: 'pro/cadastro' }] },
    ]);
    const outside = buildWhatsAppTemplate({ ...input, route: '/admin', buttonTemplates: new Set<TemplateName>(['cadastro_aprovado']) });
    expect(outside.template.components).toEqual([]);
  });
});
