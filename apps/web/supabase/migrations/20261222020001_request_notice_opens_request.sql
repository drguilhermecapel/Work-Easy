-- Plan QT-09: the notice of a new request opens that request, and the answer journey measures "request seen".
--   * /pro/pedidos?pedido=<id> joins the closed list of in-app paths (mirror: NOTIFICATION_ROUTES and routeFor in
--     supabase/functions/_shared/notifications.ts). The plain path stays valid for the notices already queued.
--   * the step (resposta, pedido_visto): the person saw at least one request waiting for an answer.

alter table public.notifications drop constraint notifications_route_check;
alter table public.notifications add constraint notifications_route_check check (
  route is null or route ~ ('^/(pedidos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                            '|atendimentos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                            '|pro/pedidos([?]pedido=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?'
                            '|pro/cadastro|corridas)$'));

create or replace function private.notification_route(p_template text, p_params jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_template in ('proposta_recebida', 'pedido_expirado')
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pedidos/' || lower(p_params ->> 'request_id')
    when p_template in ('atendimento_confirmado', 'lembrete_atendimento', 'agendamento_solicitado', 'pagamento_recebido')
         and lower(p_params ->> 'booking_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/atendimentos/' || lower(p_params ->> 'booking_id')
    when p_template = 'pedido_novo'
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pro/pedidos?pedido=' || lower(p_params ->> 'request_id')
    when p_template in ('pedido_novo', 'ocupacao_liberada') then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template = 'atualizacao_corrida' then '/corridas'
  end;
$$;

create or replace function private.journey_step_allowed(p_journey text, p_step text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_journey, p_step) in (
    ('pedido', 'jornada'), ('pedido', 'enviado'),
    ('corrida', 'jornada'), ('corrida', 'preco'), ('corrida', 'pedida'),
    ('entrar', 'jornada'), ('entrar', 'codigo_enviado'), ('entrar', 'entrou'),
    ('cadastro', 'jornada'), ('cadastro', 'enviado'),
    ('resposta', 'jornada'), ('resposta', 'pedido_visto'), ('resposta', 'proposta_enviada')
  );
$$;
