# Runbooks de operação do WorkEasy

> **Rascunho para revisão de advogado. Não é parecer jurídico.** Os pontos com dados pessoais (itens 9 e 11) e prazos de comunicação estão marcados como **[CONDICIONAL: depende de parecer]**.

| Campo | Valor |
|---|---|
| Data da validação original | 2026-11-08 |
| Estado na validação original | A equipe registrou o MVP como ainda não publicado e os testes de Asaas, WhatsApp e Resend como locais. O backend foi implantado em 25/11. Consulte as evidências posteriores antes de retomar uma pendência. [Estado por canal](operacao/14-entrega-multiplataforma.md) · [Linha de base de 27/11](operacao/15-mobilidade-de-prestadores.md) |
| Árvore conferida | `/home/user/work-easy`, branch `claude/plano-restante`, HEAD `5805947` (revisado; a primeira versão citava `ed8aa38`, 38 commits antes) |
| Banco usado na validação | Postgres 17.11 local em `127.0.0.1:54322`, sem dados nas tabelas de operação |
| Escopo | Procedimentos. Não altera código, migração, configuração nem dado. |

## Como este documento foi validado

- **Todo bloco SQL foi executado no banco local dentro de `begin; ... rollback;`** em 2026-11-08. Os `<...>` foram trocados por UUID zerado ou texto de teste. Como o banco local está vazio, as consultas retornam zero linhas. O que foi confirmado: sintaxe, nomes de colunas e tipos, e execução sem erro, exceto S09 e S44, que terminam em `not_allowed` (esperado sem atendimento real). Na revisão de 2026-11-08 os 51 blocos foram reexecutados nesse modo, e S43 foi trocada por consulta sobre `audit_log` (item 2).
- **Não confirmado:** o caminho de sucesso das funções de reparo (`transition_booking`, `private.expire_pro_plans`, `vault.update_secret`). Sem atendimento, pagamento ou perfil reais, a validação parou na exceção `not_allowed` (atendimento inexistente), que é o comportamento esperado.
- **Versão da CLI:** o repositório usa a **CLI 3.4.0** (`package.json` e workflows, DD110). Os comandos deste documento foram escritos na CLI 2.121.0 e, em 25/11/2026, reconferidos na ajuda da 3.4.0 (`npx supabase <comando> --help`): na 3, os comandos de banco (`db push`, `db dump`, `db query`, `migration repair`, `migration list`) são **locais por padrão** e só falam com o projeto vinculado com `--remote`; `secrets` e `functions` usam o projeto vinculado, ou outro com `--remote=<ref>`. `--linked` ainda funciona, com o aviso "deprecated and will be removed in v4". Mudança em projeto hospedado pede confirmação (`--yes` a pula). O `deploy-supabase.yml` já usa `--remote` e `--yes`. Nenhum desses comandos foi executado contra um projeto hospedado.
- **Comandos da CLI** (`supabase secrets`, `functions`, `migration repair`, `db dump`, `db push`): sintaxe conferida na ajuda da 3.4.0, a mesma versão do workflow `.github/workflows/deploy-supabase.yml`.
- **Atenção:** a validação inicial ocorreu com 36 migrações (HEAD `5805947`); a base atual conta com 109 migrações (até `20261124100010_deletion_clears_titles.sql`, contadas com `ls` em 25/11/2026), validadas por 89 arquivos pgTAP (`supabase/tests/database/`) no CI. Em `ed8aa38` faltam 20 (`20261109000001` a `20261109300006`); `20261108100000` está nos dois commits. As migrações `20261109000001` a `20261109000007` foram aplicadas a partir do worktree `SEG-S1` (branch `plan/seg-S1-nucleo-banco`). Procedimentos que dependem delas estão marcados **[SEG-S1]**: a tag indica a origem, não a ausência no HEAD.

## Fontes abertas nesta revisão

| Fonte | URL | Aberta em | Usada para |
|---|---|---|---|
| Supabase, Backups | https://supabase.com/docs/guides/platform/backups | 2026-11-08 | Retenção de backup diário e PITR, restauração, o que não entra no backup |
| Supabase, API keys | https://supabase.com/docs/guides/api/api-keys | 2026-11-08 | Chaves publicável e secreta, chaves legadas `anon` e `service_role` |
| Asaas, Sobre os webhooks | https://docs.asaas.com/docs/sobre-os-webhooks | 2026-11-08 | Reenvio, fila interrompida após 15 falhas, retenção de 14 dias, cabeçalho `asaas-access-token` |
| Asaas, Webhooks (página complementar) | https://docs.asaas.com/docs/webhooks-1 | 2026-11-08 | Mesmos pontos: penalidade de fila e retenção de 14 dias |
| Asaas, Penalidade de fila | https://docs.asaas.com/docs/queue-penalty | 2026-11-08 | Até 15 tentativas com espera crescente (0 s na 1ª, 3 h na 15ª); alertas nas tentativas 5, 10 e 15 |
| Asaas, Fila pausada | https://docs.asaas.com/docs/fila-pausada e https://docs.asaas.com/docs/webhooks-queue-paused | 2026-11-08 | Após 15 falhas a fila é interrompida; passos antes de reativar; eventos com mais de 14 dias são excluídos |
| Resend, Idempotency keys | https://resend.com/docs/dashboard/emails/idempotency-keys | 2026-11-08 | Cabeçalho `Idempotency-Key`; janela de 24 h; 409 com payload diferente; até 256 caracteres |
| Supabase, Rotate a leaked API key | https://supabase.com/docs/guides/security/rotate-leaked-api-keys | 2026-11-08 | Ordem de troca de chave secreta e service_role; desativação das chaves legadas |
| Supabase CLI 2.121.0 | ajuda local (`supabase <comando> --help`) | 2026-11-08 | Sintaxe de `secrets`, `functions delete`, `migration repair`, `db dump`, `db push` |
| Supabase CLI 3.4.0 | ajuda local (`npx supabase <comando> --help`) | 2026-11-25 | `--remote` no lugar de `--linked` e `--project-ref`; `--yes`; `db push --dry-run` e `--skip-vault` |

Não abertos ou não localizados (ficam como **[incerto]** no texto):

- Pesquisa na web: o limite de buscas da sessão (compartilhado entre agentes) estava esgotado. Nenhuma busca foi feita além das fontes listadas acima.

## Índice por sintoma

| Sintoma | Runbook |
|---|---|
| Asaas mostra falha no webhook, ou o mesmo evento chega de novo | item 1 |
| Cliente pagou e o atendimento continua aceito (ou cancelado com pagamento recebido) | item 2 |
| Prestador preso em "criando", sem chave de cobrança | item 3 |
| Pro ativo sem pagamento, ou quem pagou continua no grátis | item 4 |
| Mensagens em `sending`, fila vencida, ou `failed` e `skipped` | item 5 |
| Troca de segredo planejada ou por vazamento | item 6 |
| Restaurar backup ou PITR | item 7 |
| Migração falhou em produção | item 8 |
| Pedido de exportação ou exclusão de dados | item 9 |
| Suspeita de conta admin comprometida | item 10 |
| Documento de prestador apareceu fora do lugar | item 11 |
| Desligar função ou recurso rápido | item 12 |
| Manutenção planejada | item 13 |
| Função publicada com defeito, voltar à versão anterior | "Reverter Edge Functions" (fim do documento) |
| Rotina diária de checagem | "Checagens diárias" (fim do documento) e `docs/operacao/12-checagens-diarias.md` |
| Site fora do ar ou sem os cabeçalhos de segurança | `docs/operacao/13-alertas-e-monitor.md` |
| Transporte indisponível, incerto, mais caro ou concluído sem atendimento | [Mobilidade opcional dos prestadores](#mobilidade-opcional-dos-prestadores) |

## Antes de qualquer procedimento

1. **Sessão de banco.** As consultas rodam como `postgres` (SQL editor do Supabase ou `psql` com a conta de dono). Nessa sessão, `private.is_service_role()` é verdadeiro, então as funções de serviço funcionam e `private.audit` grava `via: service` com `actor_id` nulo. Coloque o motivo em `data.reason`.
2. **Segredos fora do SQL e do chat.** Ao consultar o Vault, selecione só `name` ou `id`, nunca o valor descriptografado. Um valor digitado em SQL fica no histórico do editor: apague depois.
3. **Substitua todo `<...>`.** Uma consulta com `<...>` literal falha. Os exemplos com `evt_exemplo` e `<uuid>` são placeholders.
4. **Escritas em `begin; ... commit;`.** Se um passo falha, a transação inteira é desfeita. Confira o resultado antes do `commit`.
5. **Antes de escrever:** faça o backup do item 13 e registre o estado com as consultas S16 e S36.
6. **Ordem geral:** contenção, diagnóstico, correção, verificação, registro no `audit_log` (ou no histórico de operação, quando a ação não passa pelo banco), comunicação.

---

## 1. Webhook de pagamento falhando ou duplicado

**Sintoma.** Nos Logs de Webhooks do Asaas aparecem respostas diferentes de 200, timeouts ou erros de rede. Ou o app não reflete um pagamento que o Asaas já mostra como recebido. Ou o mesmo evento aparece de novo.

**O que a função responde** (`supabase/functions/asaas-webhook/handler.ts`):

| Situação | Resposta | O que fica gravado |
|---|---|---|
| Token `asaas-access-token` errado ou ausente | 401 | Nada. Asaas reenvia. |
| `ASAAS_WEBHOOK_TOKEN` ou `ASAAS_API_KEY` não configurado | 503 | Nada. Asaas reenvia. |
| Evento já concluído | 200, `duplicate: true` | Nada muda. |
| Evento financeiro sem cobrança local | 200, `ignored: unknown_payment` e `pending: true` | Linha em `payment_events` com `processed_at` e `payment_id` nulos. O `audit_log` registra `payment_event.unknown_payment`. Uma nova entrega pode aplicar o efeito após a conciliação da cobrança. |
| Evento sem efeito (`unknown_event`, `account_mismatch` ou `unknown_payment` sem transição financeira) | 200 | Linha concluída com `payment_id` nulo. |
| Cobrança não verificada no Asaas (`unverifiable`) | 200 | Linha concluída e `payment_event.unverified` no `audit_log`. |
| Erro que se repetiria (SQLSTATE 22, 23, 42, P0, PGRST1 e PGRST2; Asaas 400 ou 422) | 200 | `payment_event.failed` no `audit_log`. |
| Falha transitória (rede, timeout, Asaas 5xx, banco) | 500 | Linha sem `processed_at`. Asaas reenvia. |

Regras do Asaas (página "Sobre os webhooks"):

- Quando uma entrega falha, o Asaas faz novas tentativas: até 15, com espera crescente (0 s na 1ª, 30 s na 2ª, até 3 h na 15ª), segundo a página "Penalidade de fila". Alertas por e-mail nas tentativas 5, 10 e 15. A entrega é "at least once": o mesmo evento pode chegar mais de uma vez (página "Sobre os webhooks").
- "Após 15 falhas consecutivas, a fila do Webhook pode ser interrompida". Os eventos continuam sendo gerados, mas não são enviados até a fila ser reativada.
- Eventos ficam guardados por 14 dias. Passado esse prazo, são excluídos.
- A página não descreve reenvio manual. O reprocessamento abaixo usa o corpo guardado em `payment_events.payload`.

**Diagnóstico.**

1. Eventos gravados e ainda pendentes (falha transitória, processamento interrompido ou evento financeiro sem cobrança local):

```sql
select asaas_event_id, event_type, payment_id, created_at
  from public.payment_events
 where processed_at is null
   and created_at < now() - interval '10 minutes'
 order by created_at;
```

2. Eventos concluídos sem cobrança ligada (ignorados). Eles não são reaplicados sozinhos:

```sql
select asaas_event_id, event_type, created_at, processed_at,
       payload -> 'payment' ->> 'id' as asaas_payment_id
  from public.payment_events
 where processed_at is not null
   and payment_id is null
   and left(event_type, 8) = 'PAYMENT_'
 order by created_at desc;
```

3. Falhas e eventos não verificados registrados:

```sql
select at, action, entity_id as asaas_event_id, data ->> 'event' as event,
       data ->> 'code' as code, data ->> 'reason' as reason, data ->> 'message' as message
  from public.audit_log
  where action in ('payment_event.failed', 'payment_event.unverified', 'payment_event.unknown_payment')
 order by at desc
 limit 100;
```

4. Eventos diferentes do mesmo tipo para a mesma cobrança. Pode ser legítimo, por exemplo quando um recebimento é desfeito e refeito:

```sql
select payment_id, event_type, count(*) as events,
       min(created_at) as first_seen, max(created_at) as last_seen
  from public.payment_events
 where payment_id is not null
 group by payment_id, event_type
having count(*) > 1
 order by last_seen desc;
```

Entrega repetida do **mesmo** evento não cria linha nova, porque `asaas_event_id` é único. Duplicidade de entrega aparece nos Logs de Webhooks do Asaas, não no banco.

**Correção.**

- **Falha transitória (S01 com linhas).** Corrija a causa (secret ausente, banco, Asaas indisponível). Confirme nos Logs de Webhooks que a entrega voltou a 200. Se a fila do Asaas ainda estiver tentando, espere.
- **Fila pausada no Asaas.** Antes de reativar, a página "Fila pausada" pede: conferir os Logs de Webhooks, identificar a causa, corrigir o endpoint, validar que ele recebe e grava o evento, e só então reativar a fila. Reative pelo painel ou pela API, seguindo o guia "Como reativar uma fila interrompida", que não foi aberto **[incerto]**. Eventos com mais de 14 dias são excluídos e não se recuperam; resolva dentro desse prazo.
- **Evento que precisa ser reaplicado** (por exemplo, `unknown_payment` porque a cobrança foi gravada depois do evento):
  1. Confirme no Asaas o estado, valor, pagador e vínculo da cobrança. Confira a correspondência em `payments` e reconcilie a linha ausente com Financeiro e Engenharia.
  2. Confira `processed_at`. O evento pendente pode receber nova entrega diretamente. Para um evento antigo concluído sem vínculo, confirme a ausência de efeito antes de reabrir a linha específica:

```sql
begin;
update public.payment_events
   set processed_at = null
 where asaas_event_id = 'evt_exemplo'
   and payment_id is null
   and processed_at is not null;
commit;
```

  3. Reenvie o corpo guardado. O handler relê a cobrança no Asaas antes de aplicar qualquer efeito, então um reenvio não muda o pagamento sem confirmação do Asaas. O corpo guardado é o redigido (sem campos de cartão); o handler lê do corpo só `id`, `event`, `payment.id` e `subscription.id`; o resto vem da leitura no Asaas. Para evento da conta raiz, use `ASAAS_WEBHOOK_TOKEN`. Para evento de subconta, use `?acct=<provider_id>` com o token derivado do item 6.

```bash
# evento.json = conteúdo da coluna payload de payment_events para o asaas_event_id
curl -sS -X POST "$SUPABASE_URL/functions/v1/asaas-webhook" \
  -H "asaas-access-token: $TOKEN" \
  -H "Content-Type: application/json" \
  --data @evento.json
```

  Para subconta: acrescente `?acct=<provider_id>` na URL e use o token derivado.

  4. Confirme que a linha ficou com `processed_at` (S01 sem a linha).
- Não altere `payments` para "dar por resolvido" sem a cobrança confirmada no Asaas. Para cobrança paga que não avançou o atendimento, use o item 2.

**Verificação.** S01 sem linhas. S02 sem o evento reprocessado. O status do pagamento avançou (ver S08). O `audit_log` tem `payment.status` ou `payment.received_after_cancel` para a cobrança.

**Prevenção.**
- Consulta diária de S01 e S03 (ou alerta equivalente). Hoje não há alerta automático no repositório.
- Acompanhe os Logs de Webhooks do Asaas, não só o banco.
- Não deixe `ASAAS_WEBHOOK_TOKEN` ou `ASAAS_API_KEY` ausente por mais que uma janela curta (ver item 12). Cada resposta 503 conta como falha para o Asaas.
- Trate `payment_event.failed` como incidente, não como ruído.

---

## 2. Cobrança paga, atendimento não avançou

**Sintoma.** O cliente vê o pagamento confirmado (ou o Asaas mostra como recebido), e o atendimento continua `accepted` ou `requested`. Ou o atendimento está `canceled` com pagamento recebido.

**Diagnóstico.**

1. Pagamentos recebidos cujo atendimento não avançou:

```sql
select p.id as payment_id, p.asaas_payment_id, p.status as payment_status,
       p.updated_at as payment_updated_at,
       b.id as booking_id, b.status as booking_status, b.canceled_reason
  from public.payments p
  join public.bookings b on b.id = p.booking_id
 where p.status in ('received', 'confirmed')
   and b.status in ('requested', 'accepted', 'canceled')
 order by p.updated_at desc;
```

2. Cobranças pendentes em atendimentos aceitos com vencimento passado. O evento pode ter se perdido. Pendente no banco não prova que o cliente não pagou: confirme no Asaas.

```sql
select p.id as payment_id, p.asaas_payment_id, p.due_date,
       b.id as booking_id, b.status as booking_status
  from public.payments p
  join public.bookings b on b.id = p.booking_id
 where p.status = 'pending'
   and b.status = 'accepted'
   and p.due_date < current_date
 order by p.due_date;
```

3. Rastro de uma cobrança. Troque `<payment_id>` e `<booking_id>`:

```sql
select e.asaas_event_id, e.event_type, e.created_at, e.processed_at
  from public.payment_events e
 where e.payment_id = '<payment_id>'
 order by e.created_at;
select a.at, a.action, a.data
  from public.audit_log a
 where a.entity = 'payments'
   and a.entity_id = '<payment_id>'
 order by a.at;
select be.at, be.from_status, be.to_status, be.reason
  from public.booking_events be
 where be.booking_id = '<booking_id>'
 order by be.at;
```

Como ler o resultado:

| O que aparece | Causa provável | Ação |
|---|---|---|
| Nenhum evento em `payment_events` | O webhook não chegou ou foi rejeitado antes de gravar | Item 1, reenvio |
| Evento com `processed_at` e `payment_id` nulos e auditoria `payment_event.unknown_payment` | A cobrança ainda não estava no banco quando o evento chegou | Item 1, conciliar a cobrança e reenviar o evento pendente |
| Evento concluído, pagamento `received`, atendimento `accepted` | Transição recusada por regra do banco (`booking_transition_refused`). **Esse caso não grava nada no `audit_log`.** Só aparece na resposta ao Asaas e nos logs da função. | Logs da função `asaas-webhook` no painel do Supabase; depois o reparo manual abaixo |
| Atendimento `canceled` e pagamento `received` | Pagamento depois do cancelamento. A função pede reembolso total. | S43 e a fila "Exigem atenção" em `/admin/pagamentos` |

4. Pagamentos que pedem ação manual do admin (reembolso recusado ou pagamento depois do cancelamento). A view `admin_payments_attention` filtra por `public.is_admin()`, então na sessão `postgres` ela retorna zero linhas mesmo com pendências. Por isso a consulta lê `audit_log` com a mesma regra da view:

```sql
select pay.id as payment_id, e.action, e.at, pay.method, pay.amount_cents, pay.status, pay.booking_id
  from public.audit_log e
  join public.payments pay on pay.id::text = e.entity_id
 where e.entity = 'payments'
   and e.action in ('payment.refund_failed', 'payment.received_after_cancel')
   and not exists (
     select 1 from public.audit_log h
      where h.entity = 'payments' and h.entity_id = e.entity_id
        and h.action in ('payment.refunded_after_cancel', 'payment.reviewed')
        and h.id > e.id)
 order by e.at desc;
```

**Correção.**

- Se o Asaas confirma o pagamento e o evento pode ser reenviado: item 1, passo 3.
- Se não há como reenviar, faça o reparo manual **somente depois de confirmar no Asaas** o status recebido, o valor e o id da cobrança.
  - Pagamento ainda `pending`: use S09. Ele marca o pagamento como `received`, avança o atendimento para `paid` e grava `payment.manual_repair`.
  - Pagamento já `received` ou `confirmed`: use S44, que só avança o atendimento.
  - Ambas chamam `transition_booking` como `postgres`. Se a transição for recusada, a transação inteira é desfeita.
- **Atendimento `canceled` com pagamento recebido:** não reative o atendimento. Veja se o reembolso foi pedido (`payment.refunded_after_cancel`) ou recusado (`payment.refund_failed`) na segunda consulta de S08 (`audit_log` do pagamento). Depois trate no painel do admin, em "Exigem atenção": reembolso manual ou `admin_review_payment`, que pede motivo. A consulta de S43 lista o que ainda falta tratar.

Blocos de reparo manual (confirme no Asaas antes de rodar; o `commit` só deve ser dado depois da conferência):

```sql
begin;
update public.payments
   set status = 'received'
 where id = '<payment_id>'
   and status = 'pending';
select public.transition_booking('<booking_id>', 'paid', 'reparo manual: <motivo>');
select private.audit('payment.manual_repair', 'payments', '<payment_id>',
                     jsonb_build_object('reason', 'reparo manual: <motivo>', 'asaas_event_id', '<evento>'));
commit;
```

```sql
begin;
select public.transition_booking('<booking_id>', 'paid', 'reparo manual: <motivo>');
select private.audit('payment.manual_repair', 'bookings', '<booking_id>',
                     jsonb_build_object('reason', 'reparo manual: <motivo>', 'asaas_event_id', '<evento>'));
commit;
```

**Verificação.** S06 sem a linha. Em `booking_events`, o último `to_status` é `paid`, com `reason` `asaas:...` ou `reparo manual: ...` (consulta 3 de S08). O pagamento está no status esperado.

**Prevenção.** S06 e S07 diariamente. Itens 1 e 12 com os alertas indicados. Nenhum reparo sem confirmação no Asaas.

---

## 3. Conta de recebimento do prestador presa

**Sintoma.** O prestador vê a ativação do recebimento travada, ou recebe `onboarding_in_progress` (409), `payment_key_missing` (409) ou `already_onboarded`. Cobranças próprias do prestador (`charges-create`) falham com `provider_payment_account_missing` (409). O cancelamento de uma cobrança própria (`payments-void`) falha com `payment_key_missing`.

**Como o código trata os estados** (`supabase/functions/asaas-onboard`). Em `provider_payment_accounts.status`, o código grava `creating`, `pending_kyc`, `active`, `key_not_stored` e `key_not_returned`. A conta nova entra em `pending_kyc` e passa a `active` quando o Asaas informa a aprovação geral (`general = APPROVED`); as telas de ganhos e de cobrança do prestador perguntam de novo quando abrem. O Asaas devolve a chave da subconta uma única vez. Se ela não entra no Vault, a conta é gravada mesmo assim, com um desses dois últimos estados. A reserva `creating` vale 5 minutos. Depois disso, a próxima chamada assume a reserva, procura a conta no Asaas pelo CPF ou CNPJ e só chama `createAccount` se não achar nenhuma (DD80).

**Diagnóstico.**

1. Contas em estado de reserva ou sem chave:

```sql
select a.provider_id, p.display_name, a.status, a.asaas_account_id, a.asaas_wallet_id,
       a.api_key_secret_id is not null as has_key_ref,
       a.created_at as created_or_claimed_at, now() - a.created_at as age
  from public.provider_payment_accounts a
  join public.providers p on p.id = a.provider_id
 where a.status in ('creating', 'key_not_stored', 'key_not_returned')
    or (a.status = 'active' and a.api_key_secret_id is null)
 order by a.created_at;
```

2. Conta com referência para um segredo que não existe no Vault:

```sql
select a.provider_id, a.status, a.api_key_secret_id
  from public.provider_payment_accounts a
  left join vault.secrets s on s.id = a.api_key_secret_id
 where a.api_key_secret_id is not null
   and s.id is null;
```

3. Cobranças da própria subconta que o webhook não pôde confirmar por falta de chave:

```sql
select created_at, entity_id as asaas_event_id, data ->> 'event' as event,
       data ->> 'reason' as reason, data ->> 'source' as source
  from public.audit_log
 where action = 'payment_event.unverified'
   and data ->> 'reason' = 'subaccount_key_missing'
 order by at desc;
```

Quem depende da chave da subconta: cobranças do próprio prestador (`charges-create`, para clientes próprios e orçamentos). Cobranças da plataforma com split (`payments-create`) usam a carteira (`asaas_wallet_id`, lida por `getProviderWallet`), e a chave serve para ler, na hora, se o Asaas aprovou a conta. Sem chave ou sem aprovação, as duas respondem `provider_payment_account_missing`.

**Correção.**

| Estado | Ação |
|---|---|
| `creating` com mais de 5 minutos e sem `asaas_wallet_id` | Procure no painel do Asaas uma subconta com o CPF ou CNPJ do prestador. Se não existe, libere a reserva com S13 e peça ao prestador que refaça a ativação. Se existe, a criação não deve ser repetida, e a conta só é ligada depois de conferir de quem ela é (ver abaixo). |
| `creating` recente | Espere 5 minutos. A ativação pode estar em andamento. |
| `pending_kyc` | Nada a corrigir no banco. Confira a situação e os documentos pendentes no painel do Asaas. Se a conta já está aprovada lá, peça ao prestador que abra os ganhos: a situação é lida de novo nessa hora. |
| `key_not_stored` ou `key_not_returned` | A chave não pode ser recuperada pelo banco. Abra chamado no Asaas com o `asaas_account_id`. Procedimento de nova chave **[incerto: não localizado na documentação aberta]**. Enquanto isso, o prestador não tem cobrança própria nem recebe com split, porque a aprovação é lida com essa chave; com o pagamento guardado (`escrow_enabled`), ele recebe pela chave Pix. Quando a chave chegar, siga "Com a chave nova em mãos", abaixo. |

**Conta à espera há muito tempo.** O S10 não mostra `pending_kyc`, nem quando o Asaas recusa a conta. Uma vez por semana, veja quem espera há mais de 3 dias e confira no painel do Asaas:

```sql
select a.provider_id, p.display_name, a.asaas_account_id, a.created_at, now() - a.created_at as age
  from public.provider_payment_accounts a
  join public.providers p on p.id = a.provider_id
 where a.status = 'pending_kyc' and a.created_at < now() - interval '3 days'
 order by a.created_at;
```

**Com a chave nova em mãos** (`key_not_stored` ou `key_not_returned`), guarde-a e devolva a conta à espera da aprovação. Só guardar a chave não basta: a conta ficaria parada no estado antigo. Os dois comandos devolvem uma linha cada; se vierem vazios, o prestador não está nesse caso e nada mudou. Depois, apague o comando do histórico do editor.

```sql
begin;
select public.store_provider_payment_secret(a.provider_id, '<chave nova>') is not null as guardada
  from public.provider_payment_accounts a
 where a.provider_id = '<provider_id>'
   and a.status in ('key_not_stored', 'key_not_returned')
   and a.asaas_account_id is not null
   and a.asaas_wallet_id is not null;

with stored as (
  update public.provider_payment_accounts a
     set status = 'pending_kyc'
   where a.provider_id = '<provider_id>'
     and a.status in ('key_not_stored', 'key_not_returned')
     and a.asaas_account_id is not null
     and a.asaas_wallet_id is not null
     and a.api_key_secret_id is not null
  returning a.provider_id, a.asaas_account_id, a.status
)
select provider_id, status,
       private.audit('payment_account.manual_repair', 'provider_payment_accounts', provider_id::text,
                     jsonb_build_object('reason', 'chave nova: <motivo>', 'status', status,
                                        'asaas_account_id', asaas_account_id)) as audited
  from stored;
commit;
```

Liberar a reserva abandonada, só quando não existe subconta no Asaas para o CPF ou CNPJ:

```sql
begin;
delete from public.provider_payment_accounts
 where provider_id = '<provider_id>'
   and status = 'creating'
   and asaas_wallet_id is null;
commit;
```

Se a subconta já existe no Asaas e a reserva está presa, peça primeiro ao prestador que refaça a ativação: a função procura a conta pelo CPF ou CNPJ, confere de quem ela é e a recupera (ver "Recuperar ativação interrompida"). Complete o registro à mão só se isso não resolver.

**Antes de ligar uma conta à mão, confira de quem ela é.** O bloco abaixo mostra se a conta é, ou já foi, de outro prestador, e só liga quando não é. Não invente o `walletId`:

```sql
begin;
select 'conta em uso' as origem, a.provider_id::text as prestador, a.created_at as quando, a.status as situacao
  from public.provider_payment_accounts a
 where a.asaas_account_id = '<conta_asaas>'
   and a.provider_id <> '<provider_id>'
union all
select 'auditoria', l.entity_id, l.at, l.action
  from public.audit_log l
 where l.entity = 'provider_payment_accounts'
   and l.data ->> 'asaas_account_id' = '<conta_asaas>'
   and l.entity_id <> '<provider_id>'
 order by quando;

with linked as (
  update public.provider_payment_accounts a
     set asaas_account_id = '<conta_asaas>',
         asaas_wallet_id = '<carteira_asaas>',
         status = 'key_not_returned'
   where a.provider_id = '<provider_id>'
     and a.status = 'creating'
     and not exists (select 1 from public.provider_payment_accounts o
                      where o.asaas_account_id = '<conta_asaas>'
                        and o.provider_id <> a.provider_id)
     and not exists (select 1 from public.audit_log l
                      where l.entity = 'provider_payment_accounts'
                        and l.data ->> 'asaas_account_id' = '<conta_asaas>'
                        and l.entity_id <> a.provider_id::text)
  returning a.provider_id, a.asaas_account_id, a.status
)
select provider_id, asaas_account_id, status,
       private.audit('payment_account.manual_repair', 'provider_payment_accounts', provider_id::text,
                     jsonb_build_object('reason', 'reparo manual: <motivo>', 'status', status,
                                        'asaas_account_id', asaas_account_id)) as audited
  from linked;
commit;
```

- **A primeira consulta veio vazia e a segunda devolveu uma linha.** A conta foi ligada, e a auditoria guardou qual.
- **A primeira consulta trouxe outro prestador.** Nada foi ligado. Compare o nome, o CPF ou CNPJ, o e-mail e o celular da conta, no painel do Asaas, com os documentos aprovados no cadastro de quem pediu, e confirme o pedido pelo contato que está na conta do Asaas, não pelo contato novo.
  - É a mesma pessoa com um login novo (excluiu a conta e voltou), e a conta não está em uso por outro login: repita o segundo comando sem o `and not exists` que lê `audit_log` e escreva no motivo quem conferiu e com que documento.
  - Não é, ou há dúvida: não ligue. Quem errou o documento refaz a ativação com o próprio CPF ou CNPJ, sem nada a apagar: a reserva é retomada depois de 5 minutos.
- **As duas vieram vazias.** A linha não está em `creating`. Volte ao diagnóstico.

**Verificação.** S10 sem a conta. Uma conta ligada à mão fica em `key_not_returned` e continua em S10 até a chave nova ser guardada ("Com a chave nova em mãos", acima). Depois disso, ou na ativação refeita pelo prestador, ela sai de S10, fica em `pending_kyc` e passa a `active` quando o Asaas aprova e o prestador abre os ganhos. S12 não cresce mais.

**Prevenção.**
- S10 diariamente. Qualquer `creating` com mais de 5 minutos é alerta.
- Guarde, fora do banco, o CPF ou CNPJ e o `asaas_account_id` de cada subconta. Eles são a forma de reconciliar com o Asaas.
- **Lacuna conhecida** (ver Apêndice A, item 5): se a função cai depois de criar a conta no Asaas e antes de gravar o registro, a chave se perde e a reserva é retomada depois de 5 minutos.

---

## 4. Assinatura Pro fora de sincronia com o Asaas

**Sintoma.** Prestador pagou e continua no plano grátis. Ou não pagou e continua Pro. Ou o Pro não acaba quando o período pago termina.

**Regras que o código aplica** (`subscriptions-manage`, `_shared/subscriptions.ts`, `asaas-webhook`):

| Status em `subscriptions` | `providers.plan` esperado | Quem altera |
|---|---|---|
| `trialing` (teste grátis) | `pro` até o fim do último dia do teste, 23:59:59 de São Paulo | `subscriptions-manage` ao assinar |
| `active` | `pro` | `asaas-webhook` em `PAYMENT_RECEIVED` ou `PAYMENT_CONFIRMED` |
| `pending` sem período pago | `free` até o primeiro pagamento | `subscriptions-manage` |
| `pending` com período pago (reassinatura) | `pro` até o fim do período | `subscriptions-manage` |
| `past_due` | `pro` até `current_period_end` mais `PRO_GRACE_DAYS`; depois `free` | `asaas-webhook` em `PAYMENT_OVERDUE`. Rebaixamento por job **[SEG-S1]** |
| `canceled` | `pro` até `current_period_end`, sem carência; depois `free` | `subscriptions-manage` ao cancelar; `asaas-webhook` em `SUBSCRIPTION_INACTIVATED` e `SUBSCRIPTION_DELETED`. Rebaixamento por job **[SEG-S1]** |

**Diagnóstico.**

1. Divergências entre `providers.plan` e a regra acima. A consulta lê a carência de `platform_settings.pro_grace_days` (o mesmo valor que o job de rebaixamento e o webhook usam, DD68); não é mais preciso trocar um `0` à mão. Ela aplica a carência também a `canceled` (a regra não tem carência) e não checa o fim do teste em `trialing`: trate cada divergência como sinal a conferir no Asaas, não como prova:

```sql
with expected as (
  select p.id as provider_id, p.plan, s.status, s.current_period_end,
         (coalesce(s.status in ('active', 'trialing'), false)
          or coalesce(s.current_period_end
                      + make_interval(days => greatest(private.setting_int('pro_grace_days', 0), 0)) > now(),
                      false)) as should_be_pro
    from public.providers p
    left join public.subscriptions s on s.provider_id = p.id
)
select provider_id, plan as provider_plan, status as subscription_status,
       current_period_end, should_be_pro
  from expected
 where (plan = 'pro') <> should_be_pro
 order by provider_id;
```

2. Confira no Asaas a assinatura cujo id está em `subscriptions.asaas_subscription_id`. O Asaas é a referência; o banco é corrigido para ele.
3. Confira se o job de rebaixamento existe:

```sql
select jobid, jobname, schedule, active
  from cron.job
 order by jobname;
```

**Correção.**

- Se um evento de assinatura falhou, veja S03 e o item 1.
- **Rebaixamento que não aconteceu** (plano `pro`, período acabou, nenhum evento chegou). O job `workeasy-expire-pro-plans` (`17 * * * *`, migração `20261109000007_pro_plan_expiry.sql`) está no HEAD `5805947` e na base local, mas não em `ed8aa38`; não verifiquei se está aplicado em produção **[SEG-S1]**. Se ele existir, rode a função agora:

```sql
select private.expire_pro_plans();
```

- **Reparo manual**, só com a assinatura confirmada no Asaas. O webhook confirma o evento pela cobrança lida no Asaas (`remote.status` em `RECEIVED` ou `CONFIRMED` para `active`, `OVERDUE` para `past_due`), não pelo status da assinatura. Ajuste `subscriptions` e `providers.plan` pela tabela acima. O exemplo abaixo mostra a assinatura ativa com fim de período em 2026-12-08. Troque o id, a data e o status conforme o Asaas:

```sql
begin;
update public.subscriptions
   set status = 'active',
       current_period_end = '2026-12-08T23:59:59-03:00'
 where provider_id = '<provider_id>';
update public.providers
   set plan = 'pro'
 where id = '<provider_id>';
select private.audit('subscription.manual_repair', 'subscriptions', '<provider_id>',
                     jsonb_build_object('reason', 'reparo manual: <motivo>', 'asaas_status', 'ACTIVE'));
commit;
```

**Verificação.** S14 sem linhas. A linha `subscriptions` e `providers.plan` batem com a tabela. O `audit_log` tem `subscription.manual_repair` (ou `provider.plan_expired`, se veio do job).

**Prevenção.**
- S14 diariamente quando o job [SEG-S1] estiver publicado. Antes disso, S14 é a única detecção.
- Mantenha `PRO_GRACE_DAYS` (variável das funções) e `pro_grace_days` (configuração no banco, usada pelo job [SEG-S1]) com o mesmo valor. Hoje são duas fontes e nada as sincroniza. O comentário da migração [SEG-S1] manda manter igual.

---

## 5. Notificações presas em `sending` ou com falha

**Sintoma.** Usuário não recebe WhatsApp ou e-mail. A fila tem linhas `queued` vencidas, `sending` antigas ou `failed`.

**Como o envio funciona** (`claim_notifications`, `private.dispatch_notifications`, `notify-dispatch`):

- O agendador `workeasy-dispatch-notifications` roda todo minuto. Ele só chama `notify-dispatch` se existem linhas vencidas ou presas **e** o Vault tem `notify_dispatch_url` e `cron_secret`. Sem essas duas chaves, não faz nada, e o job ainda aparece como `succeeded`.
- `claim_notifications` pega lotes de `queued` vencidos, e também linhas em `sending` com `claimed_at` nulo ou com mais de 10 minutos. Reivindicação fresca soma 1 em `attempts`. Retomada de linha presa não soma.
- Depois de cada envio:
  - entregue: `sent`;
  - sem credencial: `skipped` (não é reenviado automaticamente);
  - erro retriável (429, 5xx ou rede) com menos de 5 tentativas: volta a `queued` com atraso de 1, 4, 9 e 16 minutos;
  - erro não retriável (4xx como 401 ou 403, template inválido): `failed` na hora;
  - 5ª tentativa com erro retriável: `failed`.

**Diagnóstico.**

1. Visão geral da fila:

```sql
select status, channel, count(*) as n,
       min(scheduled_for) as oldest_scheduled, max(claimed_at) as last_claim
  from public.notifications
 group by status, channel
 order by status, channel;
```

2. Linhas presas em `sending`:

```sql
select id, template, channel, attempts, claimed_at, now() - claimed_at as age
  from public.notifications
 where status = 'sending'
   and (claimed_at is null or claimed_at < now() - interval '10 minutes')
 order by claimed_at nulls first;
```

3. Fila vencida (sinal de que o agendador não está rodando):

```sql
select count(*) as overdue_queued, min(scheduled_for) as oldest_due
  from public.notifications
 where status = 'queued'
   and scheduled_for < now() - interval '5 minutes';
```

4. Falhas e puladas, por motivo:

```sql
select status, channel, template, error, attempts, count(*) as n,
       max(created_at) as last_created
  from public.notifications
 where status in ('failed', 'skipped')
 group by status, channel, template, error, attempts
 order by n desc, last_created desc;
```

5. Saúde do agendador. O cron pode registrar `succeeded` mesmo quando o Vault está vazio e o despachante encerra sem chamar a função. A função `private.notify_dispatch_http_responses()` retorna as respostas de `pg_net` ligadas aos IDs do despachante. Sem fila vencida (S18 igual a 0), a ausência de respostas é normal. S20 sinaliza fila vencida sem resposta recente. Confira S21 para identificar chaves ausentes.

```sql
select j.jobname, d.status, d.return_message, d.start_time
  from cron.job j
  join cron.job_run_details d on d.jobid = j.jobid
 where j.jobname = 'workeasy-dispatch-notifications'
 order by d.start_time desc
 limit 10;
select id, status_code, timed_out, transport_error, created
  from private.notify_dispatch_http_responses()
 order by created desc
 limit 20;
```

6. Presença das chaves do agendador (só nomes):

```sql
select name
  from vault.secrets
 where name in ('notify_dispatch_url', 'cron_secret')
 order by name;
```

**Correção.**

- **Vault sem chaves** (S21 vazio): cadastre `notify_dispatch_url` e `cron_secret`, pelo SQL, por quem tem acesso ao banco de produção, usando `vault.create_secret` como descrito em `apps/web/docs/arquitetura/infra.md`. Não grave valores em arquivo versionado.
- **Linhas presas em `sending`:** o próximo ciclo as retoma depois de 10 minutos. Para acelerar, chame o despachante agora, com o segredo do agendador:

```bash
curl -sS -X POST "$SUPABASE_URL/functions/v1/notify-dispatch" \
  -H "x-cron-secret: $CRON_SECRET" -H "Content-Type: application/json" \
  -d '{"limit":20}'
```

- **`failed` por 401 ou 403** (credencial trocada, revogada ou errada): corrija a credencial primeiro (item 6), depois reenfileire:

```sql
begin;
update public.notifications
   set status = 'queued', attempts = 0, error = null, scheduled_for = now()
 where status = 'failed'
   and (error like 'http_401%' or error like 'http_403%')
   and created_at > now() - interval '2 days';
commit;
```

- **`skipped` por `whatsapp_not_configured`** (o canal não estava configurado): depois de configurar, reenfileire. A consulta deixa de fora lembretes de atendimento que já passaram:

```sql
begin;
update public.notifications
   set status = 'queued', attempts = 0, error = null, scheduled_for = now()
 where status = 'skipped'
   and channel = 'whatsapp'
   and error = 'whatsapp_not_configured'
   and (params ->> 'starts_at' is null or (params ->> 'starts_at')::timestamptz > now());
commit;
```

- **Não reenvie cobranças e lembretes antigos em massa** sem olhar o conteúdo. Lembrete de atendimento passado não deve sair.

**Verificação.** Use `HEAD` em `/functions/v1/notify-dispatch` com a autorização Bearer usada pelo agendador. HTTP 204 confirma a credencial sem consultar a fila nem contactar os provedores. HTTP 401 indica credencial inválida ou ausente na requisição. HTTP 503 indica configuração ausente na função. O aceite da entrega exige um envio controlado, com S18 e S17 sem pendência, registro `sent` em S16 e o status 200 correspondente em S20.

**Prevenção.**
- Alerta com S18 (fila vencida há mais de 5 minutos) e S17.
- Configure os canais antes de publicar a primeira notificação. Sem credencial, a mensagem vira `skipped` e não volta sozinha.
- Antes de rotacionar WhatsApp ou Resend, leia o item 6: 401 durante a troca gera `failed` definitivo.
- **Risco conhecido (ver Apêndice A, item 8):** se a linha não consegue gravar o resultado depois do envio, ela fica em `sending` e é enviada de novo depois de 10 minutos. WhatsApp: não confirmei se a Cloud API aceita chave de idempotência **[incerto]**. O Resend recebe `Idempotency-Key: notification-<id>` (`notify-dispatch`), com janela de deduplicação de 24 horas (página "Idempotency keys" do Resend, aberta em 2026-11-08).
- O [ensaio ponta a ponta](../scripts/e2e-functions.mjs) mantém um e-mail fictício em `sending` depois de o Resend simulado aceitar a primeira entrega. A reivindicação recente fica intacta. Após o vencimento, o despachante repete a chave e o conteúdo, preserva o contador de tentativas e grava `sent`. As duas chamadas recebem a mesma entrega simulada. A garantia do provedor exige o mesmo conteúdo dentro da janela de 24 horas. [Idempotência do Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)

---

## 6. Rotação de segredos

**Regra geral.** Gere o novo valor, configure-o nas funções, teste uma chamada e só então revogue o antigo. Nunca cole o valor em chat, em arquivo versionado ou em SQL que fique no histórico.

**Como trocar um segredo das Edge Functions:**

```bash
# arquivo fora do repositório, com uma linha NOME=valor; apague o arquivo depois
supabase secrets set --remote="$SUPABASE_PROJECT_ID" --env-file /caminho/fora/do/repositorio/novo.env
supabase secrets unset --remote="$SUPABASE_PROJECT_ID" NOME_DO_SEGREDO   # só para remover
```

O código lê as variáveis na inicialização do módulo (`config` em `supabase/functions/_runtime/supabase.ts`). Se uma instância já estiver rodando, pode haver intervalo com o valor antigo. Confirme com uma chamada de teste depois da troca **[incerto: propagação do secret sem redeploy não verificada]**.

| Segredo | Quem usa | O que quebra durante a troca | Ordem recomendada | Como confirmar |
|---|---|---|---|---|
| `ASAAS_API_KEY` (conta raiz) | Funções que cobram pela plataforma, `payments-void`, `account-delete`, `asaas-onboard`, `subscriptions-manage`, e o webhook (releitura de cobranças da raiz) | Chamadas à raiz respondem 503 (`payments_not_configured`: o Asaas recusou a chave). No webhook, a releitura da raiz falha com 401, que não é erro determinístico: a função responde 500 e o Asaas reenvia. Após 15 falhas seguidas, a fila pode parar. | 1) gerar nova chave no painel do Asaas **[incerto: caminho exato não aberto]**; 2) `supabase secrets set ASAAS_API_KEY`; 3) testar uma cobrança em sandbox; 4) revogar a antiga. Subcontas não mudam: a chave delas fica no Vault. | Chamada de teste; S03 sem `payment_event.failed` novo |
| `ASAAS_WEBHOOK_TOKEN` | `asaas-webhook` valida o cabeçalho. Deriva o token de cada subconta (HMAC). | **Tudo** que usa o token antigo responde 401: webhook da raiz e de **todas** as subcontas, porque o token delas é derivado deste. A fila do Asaas pode parar. | Janela de baixo movimento: 1) gerar token novo de 32 a 255 caracteres (`apps/web/supabase/functions/README.md`); 2) `supabase secrets set ASAAS_WEBHOOK_TOKEN`; 3) atualizar o webhook da conta raiz no Asaas; 4) em cada subconta, atualizar o token com o derivado (comando abaixo). `asaas-onboard` registra o webhook só na criação; não há rotina que reregistre subcontas existentes **[lacuna]**. | Com token correto, `ASAAS_API_KEY` configurada e corpo `{}`, o webhook responde 200 (`invalid_payload`). Com token antigo, 401. |
| Token derivado de subconta | Só o webhook daquela subconta | Ao trocar `ASAAS_WEBHOOK_TOKEN`, todos mudam (linha anterior) | Recalcule com o comando abaixo e atualize no painel de cada subconta | Como na linha anterior |
| `SUPABASE_SERVICE_ROLE_KEY` ou `SUPABASE_SECRET_KEYS` | Todas as funções que usam service role | A plataforma injeta a chave (`apps/web/docs/arquitetura/infra.md`). Procedimento (guia "Rotate a leaked or compromised API key", aberto em 2026-11-08): trocar por uma chave secreta nova em todos os componentes, confirmar que nenhum usa a antiga, e só então desativar a legada. Ao desativar a `service_role` legada, o guia também manda revogar o JWT secret legado. Chaves legadas continuam válidas até serem desativadas em Settings > API Keys, e criar uma chave nova não revoga a legada. O Supabase está descontinuando `anon` e `service_role` até o fim de 2026 (página "API keys"). O código lê `SUPABASE_SERVICE_ROLE_KEY` antes de `SUPABASE_SECRET_KEYS` (`_shared/config.ts`). | 1) criar a chave secreta nova; 2) confirmar qual variável a plataforma injeta nas funções; 3) testar; 4) só então desativar a legada. Use uma chave secreta por componente. | Chamada de teste com service role; sem 401 ou 403 nos logs |
| `ANTHROPIC_API_KEY` | `request-assist`, `quote-assist`, `care-summary` | Chamadas com a chave antiga falham. A cota de 60 minutos já foi consumida antes da chamada (`takeQuota`), então o usuário perde uma unidade. | Nova chave no console da Anthropic **[incerto: caminho não aberto]**; `supabase secrets set`; revogar a antiga depois do teste. | Uma chamada ao assistente sem 503 |
| `WHATSAPP_TOKEN` (e `WHATSAPP_PHONE_NUMBER_ID`) | `notify-dispatch` | 401 e 403 não são retriáveis: a linha vai direto para `failed` (`nextNotificationState`). Isso fica definitivo até reenfileirar. | Gerar o token novo antes de revogar o antigo; `supabase secrets set`; depois, S22. | S16 e S19 depois do teste |
| `RESEND_API_KEY` (e `EMAIL_FROM`) | `notify-dispatch` (e-mail) | Mesmo efeito: 401 e 403 viram `failed`. | Igual ao WhatsApp. | Igual |
| `CRON_SECRET` (função) e `cron_secret` (Vault) | `notify-dispatch` confere antes de reivindicar lotes; `private.dispatch_notifications` envia | Com valores diferentes, a função recusa a chamada e **as linhas ficam em `queued`** (`notify-dispatch/handler.ts`). S20 mostra o código HTTP da chamada do despachante. | 1) atualizar o Vault com S50 (usar o id de S47); 2) `supabase secrets set CRON_SECRET` com o mesmo valor. Faça as duas em sequência curta. | S20 com 200 depois da troca |
| Segredos de CI (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, ambiente `production`) | `deploy-supabase.yml` | O workflow de publicação falha até o segredo do GitHub ser atualizado. | Atualizar no GitHub antes de rodar o workflow de novo. | Dry run do workflow |

**Derivar o token de uma subconta** (mesma regra de `deriveSubaccountToken`, `_shared/secrets.ts`: HMAC-SHA256 com o token da plataforma como chave, sobre a string `asaas-subaccount:` seguida do id do prestador em minúsculas, saída em hexadecimal). Conferido pelo revisor em 2026-11-08: o resultado bate com `deriveSubaccountToken` (Deno) para um token e um id de teste:

```bash
PID="$(echo '<provider_id>' | tr 'A-Z' 'a-z')"
printf '%s' "asaas-subaccount:$PID" | openssl dgst -sha256 -hmac "$ASAAS_WEBHOOK_TOKEN" | awk '{print $NF}'
```

**Trocar o segredo do agendador no Vault.** Pegue o id com esta consulta:

```sql
select id, name
  from vault.secrets
 where name in ('notify_dispatch_url', 'cron_secret')
 order by name;
```

Depois rode:

```sql
begin;
select vault.update_secret('<secret_id>', '<novo valor>');
commit;
```

A validação mostrou que `vault.update_secret` não acusa erro com um id inexistente. Confira depois com S47 e com S20.

**Verificação geral.** Depois de qualquer troca: S16 e S18 sem sinal novo de falha; S03 sem `payment_event.failed` novo; uma chamada de teste em cada função afetada; o histórico de operação registra a data, o segredo (pelo nome, nunca pelo valor) e quem trocou.

---

## 7. Restauração de backup ou PITR

**O que o Supabase informa** (página "Backups", aberta em 2026-11-08):

- Backup diário: projetos Pro guardam os últimos 7 dias; Team, 14; Enterprise, até 30. O plano free não aparece entre os projetos com backup diário automático, e a página recomenda exportar com `db dump`.
- PITR é complemento pago em Pro, Team e Enterprise, com retenção de 7, 14 ou 28 dias (a página lista essas opções sem associá-las a cada plano). RPO de dois minutos. Ativar PITR desliga o backup diário.
- Restaurar para um ponto anterior **substitui o estado atual**. Para preservar os dados atuais, restaure antes para um **projeto novo**. O projeto fica inacessível durante a restauração **[incerto: não conferido na página]**.
- Não entram no backup: objetos do Storage (o banco só guarda metadados), objetos apagados depois do backup (não voltam), e senhas de papéis customizados (é preciso redefinir). Assinaturas e slots de replicação precisam ser removidos antes e recriados depois **[incerto: não conferido na página]**.
- **Não consta na página:** se Vault e Auth entram no backup **[incerto]**. Trate como não garantido até checar.

**Procedimento.**

1. **Contenha escritas arriscadas** enquanto decide. Desligue o disparo de mensagens (S37) e o assistente (item 12). Não desligue o webhook do Asaas (item 12 explica o motivo).
2. **Escolha o alvo.** Para voltar uma cópia manual, siga `docs/operacao/29-copia-e-restauracao.md` e volte ao passo 3 daqui. Restaure para um projeto novo, sempre que possível. Só sobrescreva o projeto de produção com decisão registrada do dono.
3. **Depois do restauro, confira** (no projeto restaurado):
   - Migrações e agendamentos: S40, S39, e a checagem geral de S34.
   - **Segredos das funções:** são do projeto e não estão no banco. Recrie com `supabase secrets set` (item 6). Não presuma que vieram com o backup.
   - **Webhooks do Asaas:** a URL contém o ref do projeto. Reconfigure a raiz e **cada subconta**, porque a subconta guarda `…/functions/v1/asaas-webhook?acct=<provider_id>` desde a criação (`asaas-onboard`).
   - **Vault:** confirme se as chaves das subcontas existem. S34 (última consulta) lista contas com referência sem segredo.
   - **Storage:** documentos sem arquivo. Use S32. Esses prestadores precisam reenviar; as aprovações que dependiam deles seguem valendo até o admin revisar (ver Apêndice A, item 10).
   - **Auth:** compare `auth.users` com `profiles` em S34.

Consultas de conferência pós-restauro (além de S40 e S39):

```sql
select max(version) as last_migration from supabase_migrations.schema_migrations;
select jobname, schedule, active from cron.job order by jobname;
select (select count(*) from auth.users) as auth_users,
       (select count(*) from public.profiles) as profiles,
       (select max(created_at) from public.payments) as last_payment,
       (select max(at) from public.audit_log) as last_audit;
select a.provider_id, a.status
  from public.provider_payment_accounts a
 where a.api_key_secret_id is not null
   and not exists (select 1 from vault.secrets s where s.id = a.api_key_secret_id);
```

4. **Reconcilie o que aconteceu entre o ponto restaurado e o incidente:**
   - Cobranças criadas no Asaas depois do ponto restaurado podem estar ausentes no banco. Para um evento financeiro sem cobrança local, o webhook responde 200 com `unknown_payment` e `pending: true`, registra a ocorrência e mantém o evento pendente. Reconcilie a cobrança antes de reenviar o mesmo ID de evento pelo procedimento do item 1.
   - Liste no Asaas as cobranças com referência externa `booking:<id>` (campo gravado por `payments-create`). A forma exata de busca no painel **[incerto]**.
   - Para cada cobrança paga, siga o item 2 com o id do atendimento. Se a linha de `payments` não existe, recriá-la exige valor, método e id que só o Asaas tem. Faça com o time técnico, sem SQL padronizado aqui.
   - Assinaturas: rode S14 e compare com a tabela do item 4.
   - Compare o horário do incidente com `last_payment` e `last_audit` de S34: o que aconteceu depois desse ponto não está no banco restaurado. O `audit_log` também volta ao ponto escolhido, então o registro do restauro fica fora do banco.

**Verificação.** S34 com os contadores coerentes com o ponto escolhido. S14 sem linhas. S32 com a lista explicada. Cobranças do Asaas do período conferidas uma a uma.

**Prevenção.**
- O CI web ensaia um restauro parcial com contas sintéticas em dois bancos descartáveis. O teste recria Auth e perfis no ponto exportado, verifica o vínculo e acesso por conta e confirma que novos cadastros continuam criando perfis. A restauração hospedada ainda precisa de um backup autorizado e das verificações deste item.
- O [ensaio ponta a ponta](../scripts/e2e-functions.mjs) simula uma cobrança ausente no ponto de recuperação. O evento do Asaas simulado aguarda a reposição do vínculo fictício. A nova entrega concilia o mesmo evento, confirma o valor em centavos e avança o atendimento. Uma entrega adicional é reconhecida como duplicada e preserva um único efeito no histórico.
- Escolha a retenção de PITR conforme a janela de perda aceitável. Não encontrei um RPO definido no repositório nesta revisão **[lacuna]**.
- Exporte periodicamente com `supabase db dump --remote --data-only --use-copy -s public,private,auth -f <caminho fora do repositório>` (a cópia tem dados pessoais: não a versione). Sem `--data-only`, o comando grava só a estrutura, nenhum dado. Roteiro em `docs/operacao/29-copia-e-restauracao.md`.
- Ensaie um restauro em projeto novo antes de precisar, e de novo antes da primeira cobrança real. **Ensaio de 22/12/2026, em banco local com dados inventados:** 5,1 s para criar o banco com todas as migrações, 0,2 s para copiar e 1,5 s para carregar; 328 tabelas com a mesma contagem.

---

## 8. Migração falhou em produção

**Sintoma.** O workflow "Publicar Supabase" falhou no passo de migrações ou o banco ficou em estado que o código não espera.

**Caminho normal:** o botão `publicar.yml` (`docs/operacao/10-checklist-de-publicacao.md`, "Publicar em 3 passos"), que chama o workflow abaixo e depois o do site.

**Como o deploy funciona** (`.github/workflows/deploy-supabase.yml`): execução manual, dry run por padrão. Aplica com `supabase db push --remote --skip-vault --yes` e, depois, o catálogo de produção (`supabase/catalog.sql`, com `supabase db query --remote --yes -f`, em uma transação), só se o arquivo for igual ao gerado e não passar do maior envio que a API do Supabase já aceitou (`scripts/check-catalog-sql.mjs`, DD254). `supabase/seed.sql` (desenvolvimento) nunca é aplicado. O catálogo sobrescreve áreas, ocupações, políticas e bairros com os valores do repositório: altere o catálogo só no repositório. Publica funções em outro passo; `asaas-webhook`, `notify-dispatch`, `held-payouts` e `background-check-purge` com `--no-verify-jwt`. Grupo de concorrência único, sem cancelar execução em andamento. O campo opcional `ref` publica as funções de novo a partir de um commit anterior (ver "Reverter Edge Functions", no fim deste documento). Com `dry_run` ligado nada é publicado, com ou sem `ref`: nem migração, nem catálogo, nem função; o resumo da execução lista o que seria publicado.

**Diagnóstico.**

1. Migrações registradas. Compare com o que o workflow tentou aplicar:

```sql
select version, name
  from supabase_migrations.schema_migrations
 order by version desc
 limit 5;
```

2. Estado do objeto que a migração criaria. Troque `<tabela>` pelo nome da tabela:

```sql
select to_regclass('public.<tabela>') as tabela_existe;
```

3. Lista do que falta aplicar, sem aplicar nada:

```bash
supabase db push --remote --skip-vault --dry-run
```

**Correção.**

1. **Leia a mensagem antes de repetir.** Com `deadlock detected` ou tempo esgotado, repetir é seguro: a publicação continua do arquivo que falhou. Com outra mensagem, entenda o estado primeiro.
2. **Não altere migração já aplicada.** A regra é criar uma migração nova, não editar uma já aplicada (regra única em `ARQUITETURA.md`, "Testes e CI", desde 24/11/2026). Se o arquivo que falhou tem erro, o correto é uma migração nova com o timestamp seguinte, que trate o estado parcial.
3. **Estado.** A CLI 3.8.0 aplica cada arquivo em uma transação só. Conferido em 31/12/2026, em banco local: nada do arquivo que falhou ficou, os anteriores ficaram e a repetição continuou dele. Confira os objetos com S41 mesmo assim.
4. **Histórico do banco.** Só use `supabase migration repair --status applied|reverted <versão> --remote` depois de decidir o estado real. `reverted` apenas marca o histórico; não desfaz o SQL.

```bash
supabase migration repair --status applied <versão> --remote
```

5. **Publicação de funções incompleta.** Rode de novo. Mantenha a flag `--no-verify-jwt` para `asaas-webhook`, `notify-dispatch`, `held-payouts` e `background-check-purge`, como o workflow faz. Ela também está em `supabase/config.toml` (`[functions.<nome>]`, `verify_jwt = false`), e o README das funções diz isso.
6. **Reteste.** Rode o workflow com dry run ligado, depois com a publicação de funções, conforme o caso. Os dois passos pedem a aprovação do ambiente `production` (`infra.md`).

**Verificação.** S40 mostra a migração nova na lista. S41 confirma o objeto. Os testes pgTAP rodam em banco local (`supabase test db`), nunca no de produção.

**Prevenção.**
- Faça backup antes (item 13). Em Pro, o backup diário vale para os últimos 7 dias.
- Rode `supabase db reset` e `supabase test db` localmente antes de abrir o PR, como o CI faz (`ARQUITETURA.md`, "Testes e CI").
- Mantenha o dry run como primeiro passo sempre.

---

## 9. Pedido de exportação ou exclusão de dados do titular

**Canais.** Dentro do app: `/conta` chama `account-export` (JSON com os dados do próprio usuário) e `account-delete` (exige `{"confirm":"EXCLUIR"}`). Fora do app: pedido pelo canal de atendimento. O conteúdo de `docs/juridico/10-sac-e-atendimento.md` não foi aberto nesta revisão. Prazos e forma de resposta: **[CONDICIONAL: depende de parecer]**. Procedimento de verificação de identidade para pedido fora do app: **[incerto: não definido nesta revisão]**.

**Exportação, passo a passo.**

1. Peça ao titular que gere pelo app. A função grava `data_requests` com `kind = 'export'`.
2. Se o app não entregar, gere manualmente. A lista de tabelas e o filtro do dono estão em `supabase/functions/_shared/lgpd-export.ts` (`EXPORT_PLAN` e `LINKED_CHILDREN`). A função lê cada lista até o fim, de 1.000 em 1.000 linhas (`_shared/lgpd-export-reader.ts`). Uma cópia gerada antes da publicação da DD255 trazia no máximo 1.000 linhas por lista, sem avisar: quem tem listas maiores pode gerar outra. Para pagamentos, use as colunas autorizadas:

```sql
select id, booking_id, quote_id, provider_id, payer_id, asaas_payment_id, method,
       amount_cents, platform_fee_cents, status, escrow, invoice_url, pix_qr_code,
       pix_payload, due_date, created_at, updated_at
  from public.payments
 where payer_id = '<uuid>'
    or provider_id = '<uuid>'
 order by created_at;
```

3. **Confira o campo `unavailable`.** `account-export` lê `payments` e `provider_payment_accounts` só pelas colunas concedidas ao papel `authenticated` (`PAYMENT_COLUMNS` e `PROVIDER_PAYMENT_ACCOUNT_COLUMNS` em `_shared/lgpd-export.ts`; ver Apêndice A, item 1). Se mesmo assim `payments` ou `provider_payment_accounts` aparecer nesse campo, a leitura falhou: a função não para, e a exportação deve ser completada com a consulta do passo 2. Para contas de recebimento, use as colunas do grant (`provider_id`, `asaas_account_id`, `asaas_wallet_id`, `status`, `created_at`), nunca `api_key_secret_id`. `content_reports` também é lida por coluna (`CONTENT_REPORT_COLUMNS`): a cópia leva o que a pessoa denunciou e a situação, nunca a conta por trás do conteúdo nem a anotação de quem respondeu. Uma lista que falha no meio não sai pela metade: ela vai para `unavailable`.
4. Entregue ao titular por canal que confirme identidade. Não envie o JSON completo por mensagem sem controle.
5. Consulte os pedidos abertos:

```sql
select id, user_id, kind, status, created_at, completed_at
  from public.data_requests
 where status in ('processing', 'failed')
 order by created_at desc;
```

**Exclusão, passo a passo.**

1. **Pré-checagem.** Atendimentos em `paid`, `in_progress` ou `disputed` bloqueiam a exclusão (`active_bookings`, 409). Atendimentos `accepted` sem pagamento não bloqueiam: são cancelados com aviso à outra parte. Plantões futuros em que o titular é a família ou o cuidador atribuído são cancelados com aviso às outras partes. Uma oferta de plantão que o cuidador excluído ainda tinha expira, e o plantão volta a `open` se não sobrar outra oferta. Se o titular gerencia equipes de plantão, as equipes e as escalas dele são apagadas com a conta, e quem ainda tinha plantão nelas recebe `shift_canceled_by_deletion`. Resolva antes os que bloqueiam:

```sql
select count(*) as blocking_bookings
  from public.bookings
 where (client_id = '<uuid>' or provider_id = '<uuid>')
   and status in ('paid', 'in_progress', 'disputed');
```

2. **Pedido pelo app.** Ordem no código (`account-delete/handler.ts`):
   1. grava `data_requests` `kind = 'delete'`, `status = 'processing'`;
   2. cancela a assinatura Pro e as cobranças `pending` no Asaas. Cobrança de subconta sem chave é pulada e vira tarefa de suporte (`open_support_task`, tipo `asaas_charge_without_key`): o suporte cancela no painel. Depois cancela os plantões futuros em que o titular é a família ou o cuidador atribuído e os atendimentos `accepted` sem pagamento, com aviso às outras partes (plantão em check-in que ainda não terminou: **[CONDICIONAL: depende de parecer]**);
   3. apaga a pasta `provider-documents/<user_id>/` pela API de Storage;
   4. chama `anonymize_user`, que recusa com `storage_not_empty` se restar arquivo;
   5. grava `account.delete` no `audit_log`;
   6. apaga o usuário no Auth;
   7. marca `completed`.
3. **Falha.** Se falhar nos passos 2 a 4, a função marca `failed`. Se falhar no passo 6, a função responde 500, marca `failed` e grava `account.delete_auth_failed` no `audit_log` (DD69): a anonimização já aconteceu e falta remover o login. Uma linha em `processing` há mais de uma hora é de uma execução que caiu no meio. Diagnóstico e reparo:

```sql
select status, count(*)
  from public.data_requests
 where kind = 'delete'
   and (status = 'failed' or (status = 'processing' and created_at < now() - interval '1 hour'))
 group by status;
```

   - Peça ao titular que refaça a chamada. **[incerto: repetir é seguro depois da anonimização; confirmar em homologação antes]**.
   - Se o login não puder ser removido pelo app, remova o usuário pelo painel do Auth **[incerto: caminho não aberto]** e feche o pedido:

```sql
begin;
update public.data_requests
   set status = 'completed',
       completed_at = now()
 where id = '<uuid>'
   and status in ('processing', 'failed');
commit;
```

4. **Cobranças pendentes que sobraram** (especialmente de subconta sem chave). Liste, cancele no painel do Asaas e registre:

```sql
select id, asaas_payment_id, provider_id, quote_id
  from public.payments
 where status = 'pending'
   and (payer_id = '<uuid>' or provider_id = '<uuid>');
```

5. **Arquivos que sobraram.** Não deve haver nenhum antes da anonimização:

```sql
select count(*) as files_left
  from storage.objects
 where bucket_id = 'provider-documents'
   and (storage.foldername(name))[1] = '<uuid>';
```

6. **Conferência final:**

```sql
select (select count(*) from auth.users u where u.id = '<uuid>') as auth_users_left,
       (select count(*) from public.profiles p where p.id = '<uuid>') as profiles_left,
       (select count(*) from public.data_requests r
         where r.user_id = '<uuid>' and r.kind = 'delete' and r.status <> 'completed') as open_delete_requests;
```

**Verificação.** S28 com zeros em `auth_users_left` e `profiles_left`, e nenhum pedido `delete` aberto. S27 zero. S49 sem linhas.

**Prevenção.**
- Teste o fluxo de exclusão em homologação antes de cada publicação que mexa em `anonymize_user` ou em `account-delete`.
- Os dados que ficam são registros fiscais de pagamentos e atendimentos, anonimizados (`ARQUITETURA.md`, "LGPD e auditoria"). A base legal e o prazo de guarda são questões para o parecer **[CONDICIONAL: depende de parecer]**.

---

## 10. Conta admin comprometida

**Sintoma.** Ação administrativa que o admin não fez, configuração alterada sem registro, ou acesso suspeito.

**Como as ações ficam registradas.** Ações administrativas passam por funções que gravam `audit_log` com `actor_id = auth.uid()`, então são atribuíveis ao admin. Ações feitas com service role têm `actor_id` nulo e não se atribuem a ninguém. Nas corridas, `audit_log` recebe, entre outros, o custo da viagem interrompida e o seu pagamento (`ride.cost_confirmed`, `ride.cost_paid`), a decisão de uma devolução (`ride.refund_approved`, `ride.refund_declined`) e o fechamento de uma observação do piloto (`ride.observation_closed`). Outros atos do dinheiro da corrida ficam em `private.ride_order_events` e na tabela de cada ato, também com o autor: consulte as duas fontes. O andamento de uma ocorrência, a observação do piloto e a recuperação do código de embarque ficam na tabela de cada um (`private.ride_case_updates`, `private.ride_pilot_entries`, `private.ride_pin_recoveries`), com o autor.

**Contenção (imediata).**

1. Retire o admin e as sessões. Troque `<uuid>` pelo id da conta comprometida. Access tokens já emitidos continuam válidos até expirar (`jwt_expiry = 3600` em `supabase/config.toml`, ou seja, 1 hora) **[incerto: efeito sobre a sessão revogada não confirmado]**:

```sql
begin;
delete from public.admins
 where user_id = '<uuid>';
select private.audit('admin.revoked', 'admins', '<uuid>', jsonb_build_object('reason', 'reparo manual: <motivo>'));
delete from auth.sessions
 where user_id = '<uuid>';
delete from auth.refresh_tokens
 where user_id = '<uuid>';
commit;
```

2. Troque a senha ou o método de entrada da conta **[incerto: caminho no painel de Auth não aberto]**. A configuração local (`supabase/config.toml`) deixa MFA TOTP desligado: não conferi se a produção exige MFA para admin. Tratar como lacuna até conferir.

**Inventário.**

1. Resumo das ações por tipo:

```sql
select action, count(*) as n, min(at) as first_at, max(at) as last_at
  from public.audit_log
 where actor_id = '<uuid>'
 group by action
 order by n desc;
```

2. Linha do tempo desde o início da suspeita. Ajuste a data em `at >=`:

```sql
select at, action, entity, entity_id, data
  from public.audit_log
 where actor_id = '<uuid>'
   and at >= '2026-11-01T00:00:00-03:00'
 order by at;
```

3. Reverta o que for indevido, com prioridade:
   - `setting.changed`: volte o valor anterior (campo `from`) pela tela de configurações, com outro admin.
   - `document.accepted`, `occupation.approval`, `provider.status`: revise prestador por prestador. Use a tela de cada prestador.
   - `payment.raw_viewed`: o admin viu o payload de pagamento, que contém dados do pagador. Trate como possível incidente de dados pessoais: plano de incidente interno em `docs/juridico/08-plano-de-resposta-a-incidentes.md` (consultado só em trecho) **[CONDICIONAL: depende de parecer]**.
   - `dispute.resolved` e `payment.reviewed`: revise o motivo registrado.

**Verificação.** Contagem de `admins` para o id zero; `auth.sessions` sem a conta; S29 e S30 batem com o que foi revisado. Nenhuma alteração indevida ficou pendente.

**Prevenção.** Admin novo só depois de MFA conferida em produção. Revisão mensal de S30 por admin. Sugestão, não existente hoje: exigir dois admins para mudanças de configuração de risco, como a comissão. Hoje `admin_set_setting` aceita um admin só.

---

## 11. Documento vazado no Storage

**Sintoma.** Um documento de prestador (identidade, registro, certidão) apareceu em lugar não autorizado.

**Como o acervo é guardado.** Bucket privado `provider-documents`, caminho `<provider_id>/...`. Leem o dono e o admin. O dono só apaga arquivo ainda não revisado. Admin apaga qualquer arquivo (`ARQUITETURA.md`, "Prestadores"). SQL não apaga objeto do Storage.

**Diagnóstico.**

1. Localize o objeto e o documento. Troque o caminho pelo caminho do arquivo:

```sql
select o.name, o.created_at, d.id as document_id, d.provider_id, d.status
  from storage.objects o
  left join public.provider_documents d on d.storage_path = o.name
 where o.bucket_id = 'provider-documents'
   and o.name = '<caminho>';
```

2. Documentos que já perderam o arquivo:

```sql
select d.id, d.provider_id, d.step, d.status, d.storage_path, o.id as object_id
  from public.provider_documents d
  left join storage.objects o
         on o.bucket_id = 'provider-documents' and o.name = d.storage_path
 where o.id is null;
```

**Correção.**

1. **Contenha.** Remova o arquivo pela API de Storage, como `account-delete` faz (`bucket.remove`), ou pelo painel do Storage **[incerto: caminho no painel não aberto]**. Não apague só a linha de `storage.objects`: o comentário de `anonymize_user` (`20261019000010_privacy_audit.sql`) diz que o SQL não consegue apagar objetos do Storage, então a linha sozinha deixa o conteúdo para trás.
2. **Trate o documento no banco pela tela do admin**, não por SQL. Em `/admin/prestadores/:id`, use "Devolver" (documento por conferir, `components/admin/ReviewDocument.tsx`) ou "Desfazer aceite" (já aceito, `components/admin/DocumentCard.tsx`), com motivo ("arquivo removido por incidente"). Isso muda o status para `rejected`, e o trigger `provider_documents_revoke_approvals` retira a aprovação das ocupações que dependiam do documento (`occupation.approval_revoked`, causa `document_rejected`). Se o registro deve sumir, a exclusão também revoga (causa `document_removed`).
3. **Peça novo envio** ao prestador. O registro novo passa pela análise normal.
4. **Avaliação de incidente.** Se o documento é de identidade de pessoa, trate como incidente de dados pessoais: `docs/juridico/08-plano-de-resposta-a-incidentes.md` (consultado só em trecho). Comunicações a titular e à autoridade **[CONDICIONAL: depende de parecer]**.

**Verificação.** S33 sem o objeto. S32 com o documento recusado e sem arquivo. Nenhuma aprovação ativa apoiada no documento.

**Prevenção.** Bucket privado (já). Links assinados de vida curta e registro de acesso ao Storage **[incerto: recursos da plataforma não conferidos]**. Admin revisa documentos antes de aprovar (regra já existente).

---

## 12. Desligar função ou recurso rapidamente

Alavancas que existem hoje. Confira o efeito de cada uma antes de acionar.

| Alavanca | Efeito verificado no código | Como acionar | Como desfazer | Como confirmar |
|---|---|---|---|---|
| Assistente de IA (`request-assist`, `quote-assist`, `care-summary`) | 429 `assist_rate_limited` antes de qualquer consulta (`takeQuota`, `hourlyLimit < 1`) | `supabase secrets set --remote="$SUPABASE_PROJECT_ID" ASSIST_HOURLY_LIMIT=0` | `ASSIST_HOURLY_LIMIT=10` (padrão) | Chamada de teste responde 429 |
| Comissão | `compute_platform_fee` devolve 0 quando `commission_enabled` é falso. Já é o padrão. | Tela `/admin/configuracoes`, ou `admin_set_setting('commission_enabled', 'false'::jsonb)` | Só com parecer jurídico e conta Asaas configurada (ARQUITETURA) | S36 |
| Teste grátis do Pro | Quem nunca assinou deixa de receber teste quando `pro_trial_days` é 0 | `admin_set_setting('pro_trial_days', '0'::jsonb)` logado como admin. Há o campo "Dias de teste" em `/admin/configuracoes` (`components/admin/settingDefs.ts`). Sem sessão de admin, use S35. | `admin_set_setting('pro_trial_days', '30'::jsonb)` | S36 |
| Disparo de mensagens | Para de chamar `notify-dispatch`. Linhas ficam `queued`, vencidas. | S37 | S38 | S39 e S18 |
| Cobrança de um tipo (ex.: `payments-create`) | Sem nova cobrança enquanto a função não existir | `supabase functions delete payments-create --remote="$SUPABASE_PROJECT_ID"`. A CLI não remove o arquivo local. | `supabase functions deploy payments-create --remote="$SUPABASE_PROJECT_ID"` | Chamada responde 404 |
| Prestador | Sai da busca e da página pública | Tela `/admin/prestadores/:id`: suspender com motivo | Reativar pela mesma tela. Reativar não aprova ocupação. | Busca não lista o prestador |
| Ocupação de um prestador | Sai da busca e para de receber pedidos daquela ocupação | Tela de prestador: retirar aprovação da ocupação, com motivo | Aprovar de novo (exige documentos da política) | Busca |
| Webhook do Asaas (`asaas-webhook`) | **Não recomendado.** Sem `ASAAS_WEBHOOK_TOKEN` ou `ASAAS_API_KEY` a função responde 503 antes de gravar. O Asaas reenvia; após 15 falhas seguidas a fila pode parar. | Remover o secret (`supabase secrets unset`) | Recolocar o secret | S01 e S03 depois do retorno |

Regras que valem para todas as linhas:

- **Não desligue a verificação de JWT de uma função** para contornar um problema. A flag existe na publicação (`--no-verify-jwt`, no workflow) e em `supabase/config.toml` (`verify_jwt = false` em `asaas-webhook`, `notify-dispatch`, `held-payouts` e `background-check-purge`, que checam o próprio segredo no código). A regra está no plano de incidente interno (`docs/juridico/08-plano-de-resposta-a-incidentes.md`, trecho lido nesta revisão).
- **Não há chave em `platform_settings` que desligue cobranças ou o webhook.** `commission_enabled` e `escrow_enabled` só mudam comissão e retenção, e estão `false` (S36). A alavanca de cobrança é o webhook e as credenciais descritas acima.
- **Conta de titular não tem alavanca.** A exclusão é pedido do próprio titular (item 9).

Consultas de apoio:

```sql
select key, value, updated_at
  from public.platform_settings
 where key in ('commission_enabled', 'escrow_enabled', 'pro_trial_days', 'pro_grace_days')
 order by key;
```

Ajuste de `pro_trial_days` sem sessão de admin (use só se a tela de admin estiver indisponível; grava o mesmo `audit_log` com a origem de serviço). **Este bloco não passa por `admin_set_setting`**: não tem a checagem de faixa, e o papel `authenticated` não tem mais escrita em `platform_settings` (migração `20261109400001`), então o bloco só roda com a service role ou no SQL editor. `[decisão do dono]`: manter este procedimento ou retirá-lo.

```sql
begin;
update public.platform_settings
   set value = '0'::jsonb
 where key = 'pro_trial_days';
select private.audit('setting.changed', 'platform_setting', 'pro_trial_days',
                     jsonb_build_object('to', 0, 'reason', 'reparo manual: <motivo>'));
commit;
```

Para o agendador, ler o estado e desligar:

```sql
select jobid, jobname, schedule, active
  from cron.job
 order by jobname;
```

```sql
select cron.unschedule('workeasy-dispatch-notifications');
```

Religar (guarde este bloco antes de desligar):

```sql
select cron.schedule('workeasy-dispatch-notifications', '* * * * *', 'select private.dispatch_notifications()');
```

---

## 13. Checklist de manutenção planejada

**Antes (um a dois dias antes).**

- [ ] Confirme o backup: plano do projeto e janela de retenção (item 7).
- [ ] Faça a cópia manual dos dados: `supabase db dump --remote --data-only --use-copy -s public,private,auth -f <caminho fora do repositório>`. O arquivo tem dados pessoais: guarde fora do repositório.
- [ ] Registre o estado: S39 (agendamentos), S40 (migrações), S36 (chaves), S16 (fila), S01 (eventos parados).
- [ ] Dry run: `supabase db push --remote --skip-vault --dry-run`.
- [ ] Teste local: `supabase db reset` e `supabase test db`.
- [ ] Avise quem opera. Defina a janela.

**Durante.**

- [ ] Pause o disparo de mensagens (S37). Guarde o bloco de religamento (S38).
- [ ] Aplique as migrações pelo workflow: dry run primeiro, depois a aplicação.
- [ ] Publique as funções pelo workflow, com as flags de `asaas-webhook` e `notify-dispatch`.
- [ ] Não troque token ou chave sem o procedimento do item 6.

**Depois.**

- [ ] Religue o disparo (S38) e confirme em S39.
- [ ] S01 sem linhas. S18 sem linhas depois de dois minutos.
- [ ] S10 sem conta `creating` antiga. S14 sem divergências.
- [ ] S40 mostra a versão nova.
- [ ] Teste de fumaça só em homologação. Não faça cobrança real em produção para testar.
- [ ] Registre no histórico de operação: horário, versão publicada, resultado de cada consulta, quem executou.

---

## Apêndice A. Lacunas e defeitos encontrados (estado de cada item no fim da linha)

Estes pontos foram encontrados ao ler o código e conferir o banco. Não foram corrigidos, porque a tarefa é documentação; a exceção é o item 1, já corrigido no código (`75bb6d1`). Cada um vai para a fila de correção.

1. **Exportação do titular omitia pagamentos (corrigido no código).** Até o commit `75bb6d1`, `account-export` lia `payments` e `provider_payment_accounts` com `select *`. O papel `authenticated` não tem esse privilégio (conferido: `permission denied for table payments`), e a consulta falhava mesmo sem linhas, então a exportação saía com essas tabelas em `unavailable`. Hoje `EXPORT_PLAN` lista as colunas concedidas (`PAYMENT_COLUMNS`, sem `raw`; `PROVIDER_PAYMENT_ACCOUNT_COLUMNS`, sem `api_key_secret_id`) em `supabase/functions/_shared/lgpd-export.ts`.
2. **Evento sem cobrança não se reaplica.** Quando a cobrança ainda não existe no banco, o webhook responde 200 como `unknown_payment` e marca o evento como concluído. A corrida é real: `payments-create` grava a linha **depois** do `POST /payments` no Asaas. Não há reprocessamento automático nem alerta. **Corrigido em 24/11/2026 (DD67).** O evento de dinheiro sem cobrança local continua respondido com 200, mas não é mais marcado como concluído: fica com `processed_at` nulo e grava `payment_event.unknown_payment` no `audit_log`. Uma nova entrega do Asaas (ou o reenvio pelo painel) é aplicada. Continua sem reprocessamento automático: ver "Procedimentos da rodada de 24/11/2026", item 3.
3. **Transição recusada some.** Em `asaas-webhook`, quando a regra do banco recusa a transição do atendimento, a função só registra no log e na resposta. Não grava `payment_event` nem `audit_log`. O pagamento fica `received` e o atendimento fica para trás sem trilha no banco. **Corrigido em 24/11/2026 (DD67).** A recusa grava `booking.transition_refused` no `audit_log` (entidade `bookings`, com a regra, o pagamento e o evento).
4. **Exclusão de conta pode parar em `processing`.** Se `deleteAuthUser` falha depois da anonimização, a função responde 500 e não marca `failed`. A linha de `data_requests` fica em `processing`. A anonimização já aconteceu. **Corrigido em 24/11/2026 (DD69).** A função marca o pedido como `failed` e grava `account.delete_auth_failed`; a resposta continua 500 `auth_delete_failed`.
5. **Ativação de conta pode criar subconta duplicada.** Se a função cai depois de `createAccount` e antes de `savePaymentAccount`, a chave se perde e a reserva é retomada depois de 5 minutos, chamando `createAccount` de novo. Comportamento do Asaas para CPF ou CNPJ repetido **[incerto]**. **Parcial em 24/11/2026 (DD70); recuperação implementada depois (DD80), só com fakes.** A gravação da conta é tentada 3 vezes; se nenhuma funciona, `payment_account.orphan` guarda os ids do Asaas. Agora, quando `claimOnboarding` retoma uma reserva parada, `asaas-onboard` busca a subconta por `GET /v3/accounts?cpfCnpj=` antes de criar: com uma conta que bate, gera chave nova (`POST /v3/accounts/{id}/accessTokens`) e responde `recovered: true`; com duas ou mais, responde 409 `onboarding_ambiguous`. **Nada disso foi chamado no Asaas real.** A geração de chave exige painel e IP autorizado (ver "Recuperar ativação interrompida" abaixo) **[incerto]**. **Completado em 31/12/2026:** antes de ligar uma conta, a função confere também no `audit_log` se ela foi de outro prestador, inclusive de quem já excluiu o login. Quando a criação para no meio (o Asaas cria a conta e a resposta não chega, ou a função cai antes de gravar), confira a identidade no painel do Asaas antes de completar qualquer registro à mão.
6. **Pro não rebaixa sem job.** Em `ed8aa38`, `providers.plan` não volta a `free` quando o período pago acaba e nenhum evento chega. O job que faz isso (`workeasy-expire-pro-plans`) está no HEAD `5805947` e na base local, mas não em `ed8aa38`; não verifiquei a aplicação em produção.
7. **Duas fontes para a carência do Pro.** `PRO_GRACE_DAYS` (função) e `platform_settings.pro_grace_days` (job [SEG-S1]) precisam ser iguais, e nada as sincroniza. **Corrigido em 24/11/2026 (DD68).** O webhook lê `platform_settings.pro_grace_days`; `PRO_GRACE_DAYS` vale só quando a chave não pode ser lida.
8. **Duplicata de notificação.** Se a gravação do resultado falha depois do envio, a linha fica em `sending` e é reenviada depois de 10 minutos. Não confirmei se a Cloud API do WhatsApp aceita chave de idempotência **[incerto]**.
9. **Agendador silencioso.** O job de disparo aparece como `succeeded` mesmo com o Vault vazio (conferido localmente: execuções `succeeded` sem chaves). Só `net._http_response` mostra a chamada real.
10. **Aprovação sobrevive a arquivo perdido.** Restauro ou sumiço de arquivo não revoga a aprovação. O trigger `provider_documents_revoke_approvals` (disparado por mudança de `status`, `step` ou `provider_id`, e por exclusão) revoga só quando o passo deixa de estar coberto por documento aceito.
11. **Reregistro de webhook de subconta.** Trocar `ASAAS_WEBHOOK_TOKEN` exige atualizar cada subconta. **Implementado em 24/11/2026 (DD79), só com fakes: a função `asaas-webhooks-sync` existe e foi testada, mas nunca foi chamada no Asaas real.** Usa `GET`, `POST` e `PUT /v3/webhooks` com a chave da subconta, caminhos conferidos só na documentação (T3 de `docs/pesquisa/asaas.md`, seção 18). A primeira execução deve ser `dry_run` no sandbox. Procedimento em "Re-registrar o webhook das subcontas" abaixo.
12. **Documentação desatualizada.** `supabase/functions/README.md` está correto: `verify_jwt = false` para `asaas-webhook` e `notify-dispatch` está em `supabase/config.toml` (linhas 408 a 412). Errado é o comentário do workflow `deploy-supabase.yml` ("config.toml has no [functions] entries"); a flag `--no-verify-jwt` é redundante, mas não quebra. `ARQUITETURA.md` (linhas 438 a 441) lista dois agendamentos; o banco local tem sete: `notification-counts-retention`, `product-events-retention`, `workeasy-booking-reminders`, `workeasy-dispatch-notifications`, `workeasy-expire-booking-requests`, `workeasy-expire-pro-plans` e `workeasy-expire-stale`. Cinco não estão listados no `ARQUITETURA.md`, todos com migração no HEAD. **Atualizado em 24/11/2026.** O comentário do workflow foi corrigido. `ARQUITETURA.md` agora lista os agendamentos numa tabela própria: as migrações criam oito (os sete acima e `retention-purge-daily`).
13. **Entrega do Asaas.** `ARQUITETURA.md` afirma que o Asaas "entrega ao menos uma vez e fora de ordem". A página "Sobre os webhooks" confirma entrega "at least once" (o mesmo evento pode chegar mais de uma vez). Sobre ordem, ela só remete à página de tipos de envio (sequencial ou não sequencial), não aberta **[incerto]**.
14. **Deriva da base local.** O banco local tem as 36 migrações de HEAD `5805947`; em `ed8aa38` faltam 20 (`20261109000001` a `20261109300006`). Testes e consultas feitos nele refletem o HEAD, não necessariamente o `main` nem a produção.
15. **Verificação de MFA para admin não conferida.** A configuração local desliga MFA TOTP. Não verifiquei a exigência em produção.
16. **Regra de migração contraditória.** O plano de trabalho diz para nunca editar migração aplicada. `ARQUITETURA.md`, na seção "Testes e CI", diz para editar a migração, rodar `supabase db reset` e gerar os tipos quando a assinatura do banco muda. Vale definir uma regra única. **Resolvido em 24/11/2026.** `ARQUITETURA.md`, seção "Testes e CI", traz a regra única: migração aplicada ou mesclada não se edita; a mudança entra em migração nova.

## Apêndice B. Lista de consultas

Os 51 blocos SQL deste documento correspondem a 50 consultas distintas, numeradas S01 a S50 (mapa abaixo). A consulta de S39 aparece duas vezes, nas seções 4 e 12. S43 foi trocada pela consulta sobre `audit_log` descrita no item 2. Dois blocos (S09 e S44) terminam com a exceção `not_allowed` quando o atendimento não existe, o que confirma a checagem. Nenhum bloco foi executado com dado real.

| Seção | Consultas |
|---|---|
| 1. Webhook | S01 a S05 |
| 2. Cobrança paga | S06 a S09, S43, S44 |
| 3. Conta de recebimento | S10 a S13, S45 |
| 4. Assinatura Pro | S14, S15, S39, S46 |
| 5. Notificações | S16 a S23 |
| 6. Segredos | S47, S50 |
| 7. Restauração | S34 |
| 8. Migração | S40, S41 |
| 9. Titular | S24 a S28, S42, S48, S49 |
| 10. Admin | S29 a S31 |
| 11. Storage | S32, S33 |
| 12. Alavancas | S35 a S39 |

## Expurgo diário de retenção (`retention-purge-daily`)

**O que faz.** A função `public.run_retention_purge()` roda todo dia às 03:00 (pg_cron, migração `20261118200002`, com as regras das migrações `20261118600002` e `20261118600010`). Ela apaga:

- provas de consentimento cujo `retain_until` já passou (5 anos contados da exclusão, DD39);
- eventos de acesso ao login com mais de 6 meses;
- eventos de uso do assistente com mais de 1 dia (a cota de 60 minutos não depende deles depois disso).

**Não faz.** Não remove o cadastro no Asaas (DD41: procedimento manual do operador) e não remove antecedentes retirados (essa é a rotina `background-check-purge`, agendada pela migração `20270101100002`, ver `docs/operacao/11-agendamento-de-rotinas.md`).

**Verificar em produção (ação do dono, uma vez por ambiente):**

```sql
select jobname, schedule, command, active
  from cron.job
 where jobname = 'retention-purge-daily';
```

Esperado: uma linha, `schedule = '0 3 * * *'`, `command = 'select public.run_retention_purge()'`, `active = true`.

**Se falhar.** Consulte `cron.job_run_details` pelo `jobid` do job. Uma falha de execução aparece como `failed` com a mensagem do Postgres. Não há reprocessamento automático: depois de corrigir a causa, rode `select public.run_retention_purge();` manualmente, por quem tem acesso ao banco de produção, e registre a data.

## Procedimentos da rodada de 24/11/2026

Conferidos contra o banco local desta rodada (migrações `20261124100001` a `20261124100006`). Nenhum foi executado em produção.

### 1. Abrir ou fechar a linha Cuidado e definir os bairros do piloto

> Desde 26/12/2026 (DD246), `pilot_neighborhoods` não muda mais nada nas telas: o atendimento é na cidade de São Paulo e na região metropolitana inteiras. A lista gravada só separa o placar dos portões por distrito. Deixe em `[]`.

**O que são.** Duas chaves públicas de `platform_settings`: `care_line_open` (booleano; `false` deixa a linha fora do menu de quem ainda não está nela) e `pilot_neighborhoods` (lista JSON de slugs de `neighborhoods`; `[]` oferece todos os bairros no formulário de pedido).

**Logado como admin** (grava `audit_log` pela função):

```sql
select public.admin_set_setting('pilot_neighborhoods', '["moema","vila-mariana","saude","campo-belo","jabaquara"]'::jsonb);
select public.admin_set_setting('care_line_open', 'true'::jsonb);
```

A tela `/admin/configuracoes` (seção "Lançamento") edita as duas chaves e é o caminho preferido; as chamadas acima fazem o mesmo. `admin_set_setting` confere as duas (migração `20261124100007`): `care_line_open` só aceita verdadeiro ou falso, e `pilot_neighborhoods` só aceita lista de slugs de bairros que existem, então um slug digitado errado é recusado em vez de esconder o filtro. No app, uma lista que não bate com nenhum bairro não esvazia o formulário.

**Conferir os slugs antes:**

```sql
select slug, name from public.neighborhoods where slug in ('moema','vila-mariana','saude','campo-belo','jabaquara');
```

**Efeito.** A configuração pública é lida uma vez por sessão do navegador: quem está com o app aberto vê a mudança ao recarregar. Abrir a linha Cuidado depende dos pré-requisitos de `docs/DECISOES.md`, seção 5. Em build de loja (`VITE_STORE_BUILD`) a linha não existe, qualquer que seja a chave.

**Lista de espera.** Quem escolhe um bairro fora da lista entra em `waitlist_entries`. O painel `/admin` mostra as 20 maiores combinações de bairro e serviço; a consulta completa é `select * from public.admin_waitlist_summary();` (como admin). Não há aviso automático a quem está na lista.

### 2. Tratar a fila de denúncias

1. Abra `/admin/denuncias` (padrão: abertas). Cada cartão traz o que foi denunciado como está agora, o motivo, o relato e quantas denúncias abertas existem sobre o mesmo conteúdo.
2. Decida a providência com as ferramentas que já existem: ocultar a avaliação (moderação de avaliações, `docs/operacao/07`), suspender o profissional em `/admin/prestadores/:id`, ou nenhuma.
3. Encerre a denúncia: "Encerrar com providência" ou "Arquivar sem providência", com anotação. Isso só registra a decisão (`report.resolved` no `audit_log`); não muda o conteúdo.

Denúncia de pedido não tem link para o cliente: a conta por trás do pedido está na coluna `target_user_id` de `public.admin_list_reports()`, que só a equipe chama (pela tabela `content_reports` a API não entrega essa coluna). Quando a conta que denunciou é excluída, o relato e a autoria são apagados e a denúncia continua na fila.

### 3. Evento de pagamento sem cobrança (`payment_event.unknown_payment`)

**Sintoma.** O webhook recebeu um evento que muda dinheiro (por exemplo `PAYMENT_RECEIVED`) de uma cobrança que não está em `payments`. Causas: o evento chegou antes de `payments-create` gravar a linha, ou a linha nunca foi gravada.

```sql
select at, entity_id as asaas_event_id, data
  from public.audit_log
 where action = 'payment_event.unknown_payment'
 order by at desc
 limit 20;

select asaas_event_id, event_type, created_at
  from public.payment_events
 where processed_at is null
 order by created_at desc;
```

**O que fazer.**

1. Procure a cobrança (`data ->> 'asaas_payment_id'`) em `payments.asaas_payment_id`. Quando o vínculo estiver conferido, reenvie o mesmo evento pelo procedimento do item 1. Use os [Logs de Webhooks do Asaas](https://docs.asaas.com/docs/logs-de-webhooks) para conferir as tentativas do provedor.
2. Se a linha não existe, a cobrança foi criada no Asaas e não foi gravada aqui. Não crie a linha à mão sem conferir no Asaas valor, pagador e a que atendimento ou orçamento ela pertence; trate como o caso 2 deste documento (cobrança paga, atendimento não avançou).

Um evento que fica sem processar não bloqueia a fila do Asaas e não é reaplicado sozinho.

### 4. Subconta criada e não gravada (`payment_account.orphan`)

**Sintoma.** `asaas-onboard` respondeu 500 depois que o Asaas criou a subconta. O `audit_log` tem `payment_account.orphan` com `asaas_account_id`, `asaas_wallet_id` e `key_stored`.

```sql
select at, entity_id as provider_id, data
  from public.audit_log
 where action = 'payment_account.orphan'
 order by at desc;

select provider_id, status, asaas_account_id, asaas_wallet_id, created_at
  from public.provider_payment_accounts
 where provider_id = '<provider_id>';
```

**O que conferir.** A linha de `provider_payment_accounts` deve estar em `creating`, sem carteira. Confira no painel do Asaas que a subconta existe com os ids do registro e, com a primeira consulta do caso 3 deste documento, que ela não é nem foi de outro prestador. Se `key_stored` é `true`, a chave está no Vault e a linha pode ser completada com os ids e `status = 'pending_kyc'` (com a service role; siga o caso 3 deste documento); ela passa a `active` com a aprovação do Asaas. Se é `false`, a chave se perdeu: o estado certo é `key_not_stored` e o suporte do Asaas precisa emitir chave nova. Não apague a linha `creating` sem conferir: a próxima tentativa do prestador criaria outra subconta.

### 5. Remoção do cadastro no Asaas depois do prazo (DD41)

Não há automação: depois da exclusão da conta, a chave da subconta pode não existir mais, e o prazo é fiscal.

1. Liste as contas excluídas há mais de 5 anos que tiveram conta de recebimento. A data é a de `data_requests.completed_at` do pedido `delete`; o vínculo com a subconta sai de `provider_payment_accounts` com o login e fica no `audit_log` (`payment_account.unlinked`; para quem saiu antes da migração `20261231125001`, `payment_account.create` ou `payment_account.recovered`):

```sql
select l.at as closed_at, l.entity_id as provider_id, l.data ->> 'asaas_account_id' as asaas_account_id
  from public.audit_log l
 where l.action = 'payment_account.unlinked'
   and l.at < now() - interval '5 years'
   and not exists (select 1 from public.provider_payment_accounts a
                    where a.asaas_account_id = l.data ->> 'asaas_account_id')
 order by l.at;
```

2. Confirme com o contador que o prazo de guarda acabou para aquele cadastro (DD14 e DD41; o prazo exato depende de validação).
3. Peça a remoção da subconta ao Asaas. O caminho (painel, API ou atendimento) não foi conferido [incerto]; registre no `audit_log`, com a service role, o que foi pedido e a resposta.
4. Não remova enquanto houver cobrança em aberto, disputa ou obrigação fiscal pendente na subconta.

### 6. Re-registrar o webhook das subcontas (`asaas-webhooks-sync`, DD79)

**Aviso.** A função foi escrita a partir da documentação do Asaas e testada só com fakes. **Nunca foi executada contra o Asaas real.** A primeira execução deve ser `dry_run`, no sandbox, numa conta só. Tudo marcado [incerto] abaixo depende de comportamento real.

**Quando usar.** Depois de trocar `ASAAS_WEBHOOK_TOKEN` (caso 6 deste documento, rotação de segredos), para conferir se a subconta recebeu o webhook no onboarding (R5), ou quando eventos de cobrança própria não chegam e o webhook da subconta está `interrupted` ou foi apagado no painel do prestador.

**Quem chama.** Só administrador: o JWT do usuário precisa passar em `public.is_admin()`. Outro papel recebe 403 `not_allowed`. A função usa a chave de cada subconta guardada no Vault, nunca a chave da conta-raiz, porque a documentação não diz se a raiz enxerga webhooks de subconta.

**Corpo** (todos opcionais): `provider_id` (uuid; uma conta só), `dry_run` (boolean), `cursor` (uuid, o `next_cursor` da chamada anterior), `limit` (1 a 50; padrão 20).

```bash
BASE=https://<projeto>.supabase.co/functions/v1
H=(-H "Authorization: Bearer $ADMIN_JWT" -H "apikey: $ANON" -H 'Content-Type: application/json')

# 1. Uma conta, sem escrever nada (sempre primeiro, no sandbox)
curl "${H[@]}" -d '{"provider_id":"<uuid>","dry_run":true}' $BASE/asaas-webhooks-sync

# 2. Uma conta, de verdade
curl "${H[@]}" -d '{"provider_id":"<uuid>"}' $BASE/asaas-webhooks-sync

# 3. Todas, em lotes: repita com o next_cursor até remaining ser 0 (next_cursor null)
curl "${H[@]}" -d '{"dry_run":true,"limit":20}' $BASE/asaas-webhooks-sync
curl "${H[@]}" -d '{"limit":20,"cursor":"<next_cursor>"}' $BASE/asaas-webhooks-sync
```

**Resposta.** `{ dry_run, processed, created, updated, unchanged_dry_run, key_rejected, failed, rate_limited, remaining, next_cursor, results[] }`. Cada item de `results` é `{ provider_id, result, code?, would?, duplicates? }`. A resposta e a auditoria nunca levam chave de subconta nem token. A execução grava uma entrada `asaas_webhooks.sync` no `audit_log` (contagens e códigos, sem segredo).

| `result` | O que significa | O que fazer |
|---|---|---|
| `unchanged_dry_run` | `dry_run`: nada foi escrito. `would` diz o que uma execução real faria (`create` ou `update`) | Conferir o `would` esperado; só então rodar sem `dry_run` |
| `created` | Não havia webhook com a nossa URL; foi criado (`name` `WorkEasy`, `apiVersion` 3, `SEQUENTIALLY`, token derivado) | Nada. Conferir no painel da subconta, se for a primeira execução real |
| `updated` | Havia webhook com a nossa URL; foi regravado (`url`, token derivado, `enabled: true`, `interrupted: false`, `SEQUENTIALLY`, eventos). O token não volta na listagem, então a regravação é o único jeito de garanti-lo | Nada |
| `key_rejected` | O Asaas respondeu 401 ou 403 à chave da subconta: revogada, expirada ou sem acesso (R9) **[incerto]** | A subconta precisa de chave nova (ver "Recuperar ativação interrompida"); depois rode de novo para essa conta |
| `failed` com `code` `too_many_webhooks` | A subconta já tem 10 webhooks e nenhum é o nosso. Nada foi criado | O prestador ou o suporte apaga um webhook que não usa no painel do Asaas; rode de novo |
| `failed` com `code` `email_missing` | Faltou o e-mail que o Asaas exige na criação: nem o login do prestador nem `EMAIL_FROM` têm endereço | Configurar `EMAIL_FROM` e rodar de novo |
| `failed` com `code` `key_missing` | A conta está na lista mas o Vault não devolveu a chave | Caso 3 deste documento |
| `failed` com outro `code` | Erro do Asaas (por exemplo 400 ou 422) ou falha de rede (`timeout`, `unexpected`). O código é o `code` do Asaas | Se o código é do Asaas, ler `errors[]` no log da função e corrigir a causa; se é `timeout` ou `http_5xx`, rodar de novo mais tarde |
| `duplicates` (campo extra) | Mais de um webhook com a nossa URL na subconta; só o primeiro foi tocado | Apagar o excedente no painel |

**429 (`rate_limited: true`).** O lote parou no primeiro 429 do Asaas (cota de 25.000 requisições por conta a cada 12 horas; sem `Retry-After`). Espere alguns minutos e repita com o `next_cursor` devolvido. Se `next_cursor` vier nulo com `rate_limited` verdadeiro, o 429 veio já na primeira conta: recomece sem `cursor`.

**O que não confere.** A função não lê o authToken do webhook (o Asaas não o devolve), então nunca sabe se o token atual está certo; ela só o regrava. Também não verifica se o evento chega: confira com um pagamento de teste no sandbox (T3 de `docs/pesquisa/asaas.md`).

### 7. Recuperar ativação interrompida (`asaas-onboard`, DD80)

**Aviso.** Implementado e testado só com fakes; nunca chamado no Asaas real **[incerto]**.

**O que mudou.** Se a função cai depois de `createAccount` e antes de gravar a conta, a reserva (`creating`) é retomada depois de 5 minutos. Agora, nesse caso, `asaas-onboard` busca `GET /v3/accounts?cpfCnpj=<dígitos>` com a chave da conta-raiz antes de criar:

- **Nenhuma conta.** Cria como antes.
- **Uma conta** (só vale item com `cpfCnpj` igual ao do pedido, com `id` e `walletId`; e que não seja, nem tenha sido, de outro prestador: a função lê `provider_payment_accounts` e, para quem já excluiu o login, o `audit_log`). Não cria outra. Gera chave nova com `POST /v3/accounts/{id}/accessTokens` (nome `WorkEasy`, sem expiração), guarda no Vault, grava a linha com `status = 'pending_kyc'` e responde 201 com `recovered: true`. O `audit_log` recebe `payment_account.recovered`. O webhook dessa conta não é registrado aqui: rode `asaas-webhooks-sync` para o prestador.
- **Geração de chave recusada (401 ou 403).** A conta é gravada com `status = 'key_not_returned'` e o prestador recebe a mensagem de suporte. O `audit_log` recebe `payment_account.recovered_without_key`.
- **Duas ou mais contas, ou conta que é ou foi de outro prestador.** Responde 409 `onboarding_ambiguous` e grava `payment_account.onboarding_ambiguous`, com `accounts_found`: `2` ou mais, há várias contas com o documento; `1`, a conta é ou foi de outro prestador. Nada é ligado, nenhuma chave é pedida e a reserva não é liberada. Com `2` ou mais, decida no painel do Asaas qual conta é do prestador. Com `1`, faça a conferência de identidade do caso 3 deste documento antes de ligar qualquer conta. A mesma regra vale para a conta que o Asaas devolve como recém-criada.
- **Falha na própria busca.** Responde 502 sem criar e sem liberar a reserva; o prestador pode tentar de novo.

Depois de um 400 em `createAccount`, a função faz **uma** busca por `cpfCnpj` e, se achar a conta, entra no mesmo fluxo. A resposta do Asaas a CPF repetido não está documentada, então não há código de erro tratado.

**Pré-requisito da geração de chave (painel e IP) [incerto].** Segundo a documentação, `POST /v3/accounts/{id}/accessTokens` exige (a) a chave da conta-pai, (b) gestão de chaves de subconta habilitada no painel web do Asaas, (c) IP Whitelist ativa e (d) o IP de saída das Edge Functions autorizado nela. Sem isso o Asaas recusa e a conta fica `key_not_returned`. O IP de saída das Edge Functions do Supabase não é fixo por padrão **[incerto]**: confirme com o Supabase e com o Asaas antes de depender desse caminho. Enquanto não houver chave, o suporte gera a chave no painel do Asaas e a grava como no caso 3 deste documento.

## Rodar as funções localmente com a CA do proxy

Provado em 24/11/2026 (DD94). O edge-runtime 1.77.4 ignora `DENO_CERT` ao ler o lockfile e o npm. No arquivo de ambiente do `supabase functions serve` (fora do repositório) use `DENO_TLS_CA_STORE=system` e `SSL_CERT_FILE=<caminho dentro do contêiner>` apontando para um pacote de certificados com a CA do proxy; um caminho que funcionou foi o volume `supabase_edge_runtime_workeasy` montado em `/root/.cache/deno`. A verificação de TLS fica ligada. Para apontar `ASAAS_BASE_URL` para um Asaas falso local, ele precisa ser HTTPS (o `AsaasClient` recusa `http://`), com certificado assinado por uma CA que esteja no mesmo pacote, e `APP_ENV` não pode ser `production`. Para falsificar Resend, WhatsApp e a API da Anthropic é preciso mapear os hosts no contêiner, o que o `functions serve` não permite: o agente de verificação subiu o mesmo contêiner com `docker run`. Não é necessário relé TCP quando o contêiner alcança o registro do npm.

## Provar as funções em Deno (testes e ponta a ponta)

Duas camadas, ambas a partir de `apps/web`:

- **`npm run test:deno`** (só precisa do `deno` 2.9.6 no PATH). Roda em Deno os mesmos arquivos de `test/functions` que o vitest roda em Node, sem alterá-los: `supabase/functions/_test/deno.json` troca o import `vitest` por `supabase/functions/_test/vitest.ts` (describe/it de `@std/testing/bdd`, expect de `@std/expect`, `vi.fn`/`vi.spyOn` mínimos). Faz a checagem de tipos do Deno (a mesma do `deno check`) e usa `--frozen` com o lock próprio `supabase/functions/_test/deno.lock`; o `deno.lock` das funções não muda. Ficam de fora (lista `test.exclude` no mesmo `deno.json`) só os arquivos que carregam código do app (`lib/`, `services/`) com `vi.mock`. O que o app envia entra por `test/functions/appRequests.ts`: `app-requests.test.ts` (vitest) prova que os serviços do app montam exatamente esses corpos e `app-requests-handlers.test.ts` (vitest e Deno) os entrega aos handlers reais. `supabase/functions/_test/vitest_test.ts` confere que o substituto falha quando deve.
- **`npm run test:e2e-functions`** (`scripts/e2e-functions.mjs`). Precisa da stack local de pé com a imagem do edge-runtime, Docker, `psql`, `openssl` e a porta 443 livre na máquina. Gera numa pasta temporária fora do repositório uma CA, o certificado e o arquivo de ambiente; sobe um servidor HTTPS falso para Asaas (`https://host.docker.internal/v3`), Resend, WhatsApp e Anthropic; grava o pacote de CAs no volume de cache do edge-runtime (lido no boot por `SSL_CERT_FILE`, com `DENO_TLS_CA_STORE=system`, DD94); sobe `supabase functions serve --env-file <temporário>` e aponta `api.resend.com`, `graph.facebook.com` e `api.anthropic.com` para a máquina no `/etc/hosts` do contêiner. Cria administrador, prestador aprovado (pelo caminho de revisão) e cliente com a chave de serviço e exercita: `asaas-onboard`, `subscriptions-manage` e o pagamento da assinatura pelo webhook da conta raiz, `charges-create` com o corpo do app (e a recusa de `customer`), `asaas-webhook` da subconta (token errado recusado; `PAYMENT_RECEIVED` deixa `payments.status = received` com `received_at`), `asaas-webhooks-sync` (403 para quem não é admin, `dry_run` sem escrita no Asaas), `quote-assist`, `notify-dispatch` (só quando a fila não tem linha de outro usuário), `account-delete` e a conta de recebimento de quem excluiu o login (outro cadastro com o mesmo CPF recebe `onboarding_ambiguous`), conferindo no banco. No fim apaga o que criou, varre as tabelas atrás de sobras e derruba o runtime; ficam só as linhas do `audit_log` (a tabela só aceita inserção). Código de saída 0 só com todas as verificações e a limpeza completas. Recusa começar se outro `functions serve` do projeto estiver de pé (o contêiner é o mesmo). `E2E_KEEP=1` mantém a pasta temporária, com o log do runtime.

## Ver antes de publicar (prévia e jornadas no celular)

Para ver uma branch no celular, rode o workflow "Prévia do site" (`preview-web.yml`) com a `ref`. O endereço `https://previa.<projeto>.pages.dev` sai no resumo da execução, com dados de homologação, a faixa "Prévia — dados de teste" e a vitrine do kit em `/vitrine`. Para as capturas, rode "Jornadas no celular" (`journeys.yml`, modo `mock`, ou `previa` com o endereço) e baixe o artefato `jornadas-<id>`: abra `index.html`. Localmente: `npm run journeys -- --mock` (uma jornada: `--journey vitrine`). Antes do primeiro uso, crie o ambiente `preview` no GitHub (variáveis `PREVIEW_*` e o token só de Pages) e inclua o endereço da prévia nas URLs de redirecionamento do Auth da homologação. Nunca copie um valor de produção: o workflow recusa o projeto de produção antes do build.

## Reversão do site no Cloudflare Pages

- **Via painel do Cloudflare:** acesse **Workers & Pages** -> selecione o projeto -> **Deployments** -> abra o menu do último deploy íntegro -> **Rollback to this deployment**.
- **Alternativa via GitHub Actions:** o `deploy-web.yml` só publica a partir de `main` e não tem campo de commit. Reexecute (Re-run) uma execução anterior que publicou o commit íntegro, ou reverta o commit em `main` e publique de novo. Nenhum dos dois caminhos foi ensaiado.

## Reverter Edge Functions

Não há artefato versionado de função: o Supabase guarda a versão publicada, mas o repositório é a fonte. Reverter é **publicar de novo, a partir de um commit anterior**, com as mesmas flags. O workflow `deploy-supabase.yml` faz isso com o campo opcional `ref`. A reversão não toca o banco: migrações não têm volta (item 8), e o catálogo não é reaplicado.

**Quando usar.** Uma função publicada passou a falhar (resposta 500, erro novo nos logs) e o commit anterior funcionava. Se o defeito está no banco ou numa migração, reverter a função não resolve: siga o item 8. Se a função precisa só parar, use o item 12.

**Antes.**

1. Ache o commit bom: o último que funcionava, em `git log --oneline -- apps/web/supabase/functions` ou no histórico do workflow "Publicar Supabase" (o resumo de cada execução registra o SHA publicado). O commit precisa estar no histórico de `main`: o workflow recusa qualquer outro.
2. **Compatibilidade com o banco.** Migrações novas ficam aplicadas. A função antiga vai rodar contra o schema novo. Veja o que mudou entre o commit bom e `main`: `git diff --stat <sha> origin/main -- apps/web/supabase/migrations`. Migração que só adiciona coluna ou tabela costuma ser compatível; renomear ou remover coluna, mudar assinatura de função do banco ou apertar uma regra pode quebrar a função antiga. O workflow emite um aviso com a contagem de migrações novas. Na dúvida, não reverta: corrija para frente.
3. **Funções criadas depois do commit bom não somem.** O workflow republica só as funções que existem no commit; as outras ficam como estão. Para tirar uma, use `supabase functions delete` (item 12).
4. Registre o motivo no histórico de operação.

**Ensaio (nada é publicado).** Execute **Actions, Publicar Supabase, Run workflow**, a partir de `main`, com:

| Campo | Valor |
|---|---|
| Ensaio: não publica nada (`dry_run`) | ligado |
| Publicar as Edge Functions (`deploy_functions`) | ligado |
| `ref` | o SHA, a tag ou a branch do commit bom |

O ambiente `production` pede aprovação; mesmo no ensaio o job só lê o repositório e vincula o projeto, e não publica nada (desde a decisão do coordenador de 24/11/2026 o `dry_run` vale também sem `ref`). Confira no resumo da execução: modo "reversão de Edge Functions", o **SHA publicado** (deve ser o do commit bom, não o de `main`), o aviso de migrações novas, a lista de funções que seriam publicadas (as três sem JWT marcadas) e a linha "Ensaio (dry_run): nada foi publicado". O ensaio falha, de propósito, se o `ref` não está no histórico de `main` ou se `deploy_functions` está desligado.

**Reversão de verdade.** Os mesmos campos, com `dry_run` **desligado**. O workflow publica cada função do commit (`asaas-webhook`, `notify-dispatch`, `held-payouts` e `background-check-purge` com `--no-verify-jwt`; as demais com verificação de JWT) e registra no resumo o SHA e cada função publicada.

**Verificação.**

1. O resumo da execução mostra o SHA esperado e a lista de funções.
2. Chame a função afetada (ou espere o próximo evento real) e confirme que o erro parou: logs da função no painel do Supabase.
3. Rode as checagens diárias (`scripts/ops-daily-checks.sql`): S01, S03 e S18 sem linhas novas.
4. Para voltar à versão mais nova depois de corrigir o defeito: rode o workflow sem `ref`, com `deploy_functions` ligado.

**Limites.**

- Na validação original, a lógica do `ref` (recusa de commit fora de `main`, SHA e aviso de migrações no resumo) foi ensaiada em repositório local. Para verificar execução de reversão, use o histórico do workflow e o SHA de destino. A implantação do backend está registrada no [O14](operacao/14-entrega-multiplataforma.md).
- `supabase functions deploy` publica o código do commit, mas não restaura segredos (`supabase secrets`): eles não mudam com a reversão.
- Funções que dependem de arquivos em `_shared` usam a versão de `_shared` do commit escolhido.

## Checagens diárias

As consultas S01, S03, S06, S07, S10, S14, S16, S17, S18 e S20 (mais S21, as chaves do agendador) estão reunidas, somente leitura, em `apps/web/scripts/ops-daily-checks.sql`, com um painel final de contagens. Como rodar e como ler cada linha: `docs/operacao/12-checagens-diarias.md`. Quando uma linha do painel diz ATENCAO, o runbook do item indicado no cabeçalho da consulta é o procedimento.

Divergências encontradas ao reunir as consultas contra o schema de 24/11/2026 (109 migrações): todas executam sem erro. Duas diferem do texto antigo deste documento: a S14 agora lê a carência de `platform_settings.pro_grace_days` (antes pedia para trocar um `0` à mão; `PRO_GRACE_DAYS` da função só vale quando a chave não pode ser lida, DD68), e a S21 lê `vault.secrets` (só o nome) em vez de `vault.decrypted_secrets`, para nunca tocar o valor.

## Previsão de chegada errada (DM-08)

Veja a seção 7 de `docs/operacao/31-despacho-por-posicao-e-escala.md`: como medir o erro, ler o fator e saber se o roteador respondeu.

## Serviço de mapas no limite ou falhando (sinal L04, DM-07)

1. Veja qual foi: `select * from private.ride_provider_usage where day >= current_date - 1 order by day desc, calls desc;`
2. **Muitas falhas em `openrouteservice`:** confira a chave `ORS_API_KEY` na conta do provedor. Com `OSRM_URL` configurado, a reserva responde sozinha; sem ele, a busca de motorista segue por linha reta, mas o preço não sai.
3. **Perto do limite:** a conta zera sozinha a cada dia. Se repetir por 3 dias, é hora de decidir entre plano pago e servidor próprio de rotas (cerca de R$ 120 por mês).
4. **Falhas em `geoapify`:** confira `GEOAPIFY_API_KEY`. Não há troca automática de empresa na busca de endereço, porque a política de privacidade cita só a Geoapify. A pessoa ainda pode marcar o ponto no mapa.

Limites de cada provedor: seção 8 de `docs/operacao/31-despacho-por-posicao-e-escala.md`.

## Cadastro de motorista atrasado (sinal L05, DM-11)

Em `/admin/corridas`, a fila mostra a data prevista de cada ficha, com as atrasadas na frente. Aprove ou devolva marcando o que precisa vir de novo. Se atrasar toda semana, aumente o prazo em "O que está ligado" ou chame a segunda pessoa.

## Mudar o preço das corridas (DM-12)

1. Em `/admin/corridas/tarifas`, um administrador propõe os valores, o início e o motivo.
2. Outro administrador abre a mesma tela, confere o antes e o depois e aprova, pelo menos 10 minutos antes do início.
3. Errou e ainda não começou: "Cancelar este preço" vale na hora. Já começou: proponha o valor certo; o menor início possível é daqui a 10 minutos.

## Tempo de espera no embarque e cancelamento contestado (DM-13)

1. Em `/admin/corridas/tarifas`, seção "Espera no embarque", um administrador propõe os minutos e o motivo; outro aprova na mesma tela. Vale para corridas aceitas depois disso.
2. Para parar, use o desligamento da mesma seção. Vale na hora: as corridas novas canceladas voltam à apuração manual.
3. Se alguém contestar um cancelamento pela ajuda, o painel financeiro da corrida mostra quem encerrou, os horários, a distância até o embarque e a taxa da regra. Confira e registre o custo comprovado, que pode ser zero.

## Atualizar o mapa da região metropolitana (mensal, DM-09)

Passos, conferência e volta atrás em [`maps/README.md`](../maps/README.md), seção "Mapa da região metropolitana". Se o arquivo próprio sair do ar, o aplicativo usa o OpenFreeMap sozinho; não há urgência.

## Verificar o site publicado

`apps/web/scripts/healthcheck.mjs` confere se o site responde 200 e envia os cabeçalhos de `public/_headers`. Uso e ligação a um agendador ou monitor externo: `docs/operacao/13-alertas-e-monitor.md`.


## Configurar a origem pública no Supabase

Para publicar o site, use o workflow Pages em `main`, confirme `DEPLOY` e marque `sync_auth_templates` para sincronizar origem e login após a validação da hospedagem, remetente e build. Com a opção desligada, o workflow exige que o backend já esteja configurado.

Para ensaiar ou aplicar a origem separadamente, no workflow `deploy-supabase.yml`, selecione `main`, ligue `site_origin_only`, deixe `ref` vazio e mantenha as outras opções de publicação desligadas. Comece com `dry_run=true`. O resumo informa os campos de Auth pendentes e o resultado de CORS. Repita com `dry_run=false` para aplicar o plano ao projeto WorkEasy.

Se `VITE_SITE_URL` indicar outra origem HTTPS já validada no Pages, no Auth e no CORS, ela também pode ser publicada. A configuração automática de novas URLs é limitada ao domínio registrado.

O workflow define `SITE_URL=https://workeasy.ia.br` nas Edge Functions quando a variável está ausente e o domínio precisa da permissão. A verificação usa OPTIONS em `account-export` e `account-delete` para o site, os quatro esquemas nativos e uma origem externa de controle. No Auth, a URL de produção substitui apenas o padrão local ou um campo vazio. O retorno exato `https://workeasy.ia.br/conta` é acrescentado à lista remota, preservando entradas anteriores. O token de Edge vem de `production.SUPABASE_ACCESS_TOKEN`. Auth usa `SUPABASE_AUTH_CONFIG_TOKEN` quando disponível.

No deploy web, a variável protegida `production.SUPABASE_AUTH_TOKEN_SOURCE` aceita `config` (padrão, token específico quando presente, senão o geral) ou `access` (somente `SUPABASE_ACCESS_TOKEN`). Use `access` para selecionar expressamente a credencial geral existente quando o override específico estiver inválido; os preflights ainda precisam comprovar seu acesso a Auth antes de qualquer escrita. A seleção vale para origem, remetente, modelos e releituras, sem troca automática após HTTP 401/403. Os logs mostram apenas o nome do secret selecionado. Para voltar ao token específico após substituí-lo, defina `config`. Essa variável não altera o workflow Supabase.

Se houver conflito, confira no painel **Edge Functions → Secrets** e **Authentication → URL Configuration** qual aplicação usa o valor atual antes de qualquer substituição. Os dois workflows compartilham um grupo de concorrência de produção. O Actions mantém uma execução ativa e, por padrão, apenas uma pendente por grupo. A API de configuração não oferece escrita condicional. Evite editar essas duas URLs diretamente no painel enquanto a execução estiver em andamento. Se uma execução for interrompida entre as duas etapas, rode o ensaio novamente. Na recuperação, preserve as URLs anteriores em uso e remova apenas a entrada acrescentada, se a aplicação deixar de usar este domínio. [Variáveis das funções](https://supabase.com/docs/guides/functions/secrets) · [URLs de redirecionamento](https://supabase.com/docs/guides/auth/redirect-urls)

## Mobilidade opcional dos prestadores

**Procedimento proposto para M1 e M2, de 27/11/2026.** Em M1, o plantonista registra versões, aceites, acontecimentos e comprovantes no registro restrito do piloto e utiliza o canal comercial permitido ao WorkEasy. Em M2, consulta e concilia o mesmo histórico pelo adaptador autorizado. Toda simulação recebe marca de ensaio desde a abertura. A abertura de reservas reais e a permissão para obter remuneração de mobilidade têm aprovações próprias. [D13](DECISOES.md) · [Operação, escala e dependências do piloto](operacao/15-mobilidade-de-prestadores.md) · [Contrato técnico](ARQUITETURA.md#mobilidade-opcional-dos-prestadores)

**Abertura e fechamento do turno.** O responsável escalado confere a janela e o substituto no plano concierge, testa o canal humano comunicado ao cliente e ao prestador, verifica o canal de contingência com o operador e lê as pendências do turno anterior. Antes do aceite, confirma que a equipe cobrirá a ida e o retorno real ou continuação, inclusive o tempo de resolução de um atraso. Reserva que ultrapasse a cobertura exige nova janela ou alternativa aceita. Uma viagem em curso mantém responsável até encerramento ou passagem nominal a outro plantonista. O fundador recebe a escala de decisões comerciais e presta apoio nos horários combinados com a atividade clínica. A operação diária cabe ao plantonista e ao substituto. [Janela e escala do M1](operacao/01-plano-de-45-dias-concierge.md)

**Cotação antes do aceite.** Abrir a consulta pelo ID do pedido/proposta ou pelo rascunho estável do agendamento direto. Registrar a alternativa viável sem transporte contratado, o serviço, a janela e os participantes. Conferir o operador e o arranjo vigente para aquela região e ocupação. Mostrar preço do serviço, cada trecho, adicionais, pagadores, teto, total e regras de cancelamento. Ao profissional, informar repasse líquido esperado, trajeto, espera e retorno ou próximo compromisso. Oferecer ajuda para escolher, aceitar, recusar ou reagendar. Se a oferta for recusada ou expirar, encerrar a consulta e iniciar o prazo de expurgo.

**Antes de contratar o trecho.** Localizar o atendimento aceito no sistema e conferir se corresponde à oferta escolhida. Registrar o aceite do transporte pelo prestador e da despesa por cada pagador na mesma versão válida. No registro do piloto, promover uma única vez o rascunho ao itinerário desse atendimento. Conferir posição, tentativa já existente, cobertura e saldo do teto antes de usar o canal do parceiro. Com aceite vencido, ausência de pagador confirmado ou retorno necessário sem solução, oferecer recotação, deslocamento próprio, profissional próximo ou reagendamento.

**Durante e depois.** Registrar por trecho reserva confirmada pelo operador, embarque do profissional, desembarque e chegada ao endereço. Comunicar ETA com fonte e horário da atualização, oferecendo contato do plantão quando faltar previsão. O prestador registra início e fim do atendimento. Após cada trecho, recolher comprovante e despesa final. Para um segundo atendimento, registrar o trecho entre os dois e o acordo de custeio uma única vez. A conciliação verifica também o retorno combinado, desdobramentos e os dois componentes financeiros. [Modelo econômico](operacao/09-modelo-financeiro.md)

| Situação | Ação do plantonista | Evidência para decidir custo e encerrar |
|---|---|---|
| Cotação vence, falta veículo, veículo/equipamento é incompatível ou a tarifa ultrapassa o teto | Suspender envio. Consultar opção permitida com capacidade e janela compatíveis ou oferecer alternativa sem corrida. Apresentar nova cotação e recuperar os aceites afetados antes de assumir despesa. | Validade, capacidade e preço por trecho, alternativa escolhida, versão aceita, teto e pagador. Registrar recusa no denominador de O08. |
| Reserva ou cancelamento enviado sem resposta, inclusive pelo portal | Marcar “resultado desconhecido” ou “cancelamento pendente”. Anotar hora, tentativa, referência, último estado e plantonista. Consultar conta e operador pelo canal permitido. Manter a mesma posição do itinerário bloqueada em todos os canais, mesmo após recotação, troca de parceiro ou abertura de estorno. Passar ao suplente a referência da tentativa. Descartar o ponto preciso assim que cessar a necessidade operacional de orientar o transporte e continuar a apuração pelo protocolo. Avisar cliente e profissional da incerteza e oferecer opção sem segunda reserva. | Localizar viagem, obter confirmação de inexistência ou encerramento e custo, ou obter número de ocorrência e próxima consulta. Reabrir tentativa apenas após resolução confirmada. Valor incerto fica em apuração. |
| Alteração de prestador, endereço, horário ou veículo | Verificar possibilidade e custo de alteração. Se exigir cancelamento, usar o procedimento de confirmação acima, revalidar agenda, equipamento e política da nova ocupação. Nova versão de cotação e aceites pertinentes antecedem o compromisso alterado. Revogar o acesso do substituído aos próximos pontos. | Referência e custo do trecho anterior, vínculo correto ao atendimento, nova autorização e novas instruções ao operador. |
| Cliente, profissional ou operador cancela antes ou depois do embarque | Identificar solicitante, instante, motivo e trecho. Consultar a tabela aceita e pedir confirmação ao operador. Depois do embarque, priorizar desembarque seguro e plano de retorno. Oferecer substituto, deslocamento próprio ou reagendamento se viável. Tratar cancelamento do serviço em seu fluxo próprio. | Referência, fase efetiva da corrida, recibo ou obrigação em apuração, responsabilidade atribuída pela regra aceita. Registrar eventual cobertura da plataforma. |
| Ausência no embarque ou no endereço do serviço | Conferir ponto, horário, tolerância contratada, comunicação e tentativas de contato pelo plantão. Ouvir as duas partes. Diferenciar motorista ausente, profissional ausente e cliente ausente no local. Manter retorno seguro do prestador. | Horário e fonte dos eventos, confirmação do operador, custo efetivo, regra aplicada, contestação e alternativa oferecida. |
| Corrida concluída com serviço cancelado ou contestado | Obter recibo da viagem e tratar o atendimento nas regras próprias de cancelamento/disputa. Se o serviço não ocorreu, registrar essa informação e o custo real inclusive no piloto comparativo. | Lançamentos de corrida e de serviço independentes, pagadores, assunção da diferença ou estorno documentados. O evento da corrida jamais libera o repasse do atendimento. |
| Serviço termina cedo ou tarde e requer retorno, continuação ou espera | Consultar disponibilidade real, data, preço e limite do novo trecho. Informar participantes e o próximo cliente apenas sobre a própria janela. Se houver motorista aguardando, calcular o tempo inteiro pela tarifa contratada e obter autorização antes de estender. Acionar contingência de retorno e passagem de plantão se necessário. | Tempos reais de serviço, deslocamento e espera, inclusão do custo do retorno ou continuação, diferença de preço e aceites, inclusive em atraso. |
| Estacionamento, pedágio, bagagem, espera ou tarifa final diverge | Conferir se o item estava incluído, teto por pagador e recibo. Para gasto novo acima do teto, obter autorização antes de incorrê-lo. Se o operador já cobrou excesso, abrir divergência, registrar obrigação e encaminhar a contestação ou cobertura contratual. | Comparação por item entre estimado, autorizado, faturado e recebido, resolução e eventual débito externo. Valor além do aceito fica fora de cobrança automática do pagador. |
| Pagamento falho, débito incerto, duplicidade, disputa ou estorno parcial | Conferir referência do componente no PSP ou na conta do operador. Em resultado desconhecido, consultar e conciliar antes de repetir. Validar destinatário e saldo a restituir. Vincular ajuste, comprovante e chave da operação à transação original. | Extrato do PSP ou do parceiro, recibo, valor confirmado e prazo do saldo remanescente. Disputa de mobilidade tem protocolo próprio e preserva obrigações do serviço. |
| Envio de endereço indevido ou acesso por terceiro | Fechar acesso, suspender novas reservas do escopo afetado, preservar a evidência mínima, acionar responsável por privacidade e usar canal reservado para contato. Coordenar segurança e retorno dos passageiros em curso. | Ocorrência com responsável, acessos revogados, alcance, avaliação das comunicações devidas e verificação do reparo. Aplicar procedimentos de privacidade e expurgo. [Minuta de privacidade](juridico/03-politica-de-privacidade.md) |

**Expurgo e restauração.** Conferir o vencimento de cada cotação recusada ou expirada sem reserva e o fechamento do último trecho do itinerário. Verificar o descarte do ponto preciso até 24 h após o respectivo marco, inclusive em registros manuais. Usar referências minimizadas para falhas, cancelamentos pendentes e custos em apuração. Acionar o encarregado diante de uma cópia em payload bruto, fila de mensagens com falha, log, recibo, anexo ou backup. Registrar o local afetado e a ação de expurgo sem transcrever o endereço. Após restauração, reaplicar o registro de descarte antes de liberar consultas. O encarregado confere exceções individualizadas com base, finalidade, responsável e data final. [OP-29](juridico/07-registro-das-operacoes-de-tratamento.md)

**Conciliação e recuperação.** Ao fechar o turno, a operação confronta todo trecho e tentativa com o extrato do operador, cada autorização e cada lançamento por componente. O financeiro confere pagador, recibo, conta creditada, subsídio, custo de suporte e do tempo do fundador, repasse e eventuais estornos. Inclui desembolsos sem serviço e viagens com saldo a liquidar. Um valor ainda não confirmado permanece em aberto com responsável e prazo acordado com o operador. Só classificar um trecho como gratuito com evidência de custo final zero.

Em caso de duplicidade financeira, incidente crítico de privacidade ou critério de parada de O08, suspender novas reservas/monetização no recorte afetado, preservar consulta, assistência às viagens em curso, cancelamentos confirmados e conciliação. A retomada requer causa identificada, obrigações reconciliadas, verificação da correção e liberação registrada pelos responsáveis. Medir cada retomada com o histórico real e o modo de operação. [Critérios de interrupção e avanço](operacao/08-metricas-e-portoes.md)

## Rede direta de motoristas

Na abertura do turno, o titular e o suplente verificam escalas de ida e retorno, motorista/veículo válidos, limites ainda disponíveis, pontos de encontro, canal humano, filas de suporte e conexão. Consultar O16 para os responsáveis externos. Autorizar apenas a capacidade que passou pela homologação. O telefone do plantão e o contato alternativo precisam estar visíveis aos participantes do corredor antes de abrir a oferta.

Os registros do ambiente real que a abertura confere (áreas do corredor, modalidades, chaves da rede, apólice, escala e canal do plantão, sentido do corredor no PSP, liberação financeira e Pix) ficam em `/admin/corridas/liberacao` (**Liberação do turno**, DD132). Ligar ou ampliar é uma proposta que só vale quando outro administrador financeiro ativo aprova, vendo o antes e o depois; a proposta vence em 72 horas. Antes de abrir a oferta, conferir na tela que não há proposta pendente para a janela e que as validades cobrem o último retorno. Para parar, usar **Desligar** ou **Encerrar** na mesma tela: vale na hora, por um administrador, com motivo.

| Sinal | Ação da operação e registro |
|---|---|
| Falta de veículo, desistência, atraso ou ausência | Consultar estado e último evento. Avisar passageiro e pagador. Combinar substituto elegível, deslocamento próprio ou reagendamento. Registrar causa, ator, custo e impacto no serviço. A previsão de chegada deve indicar quando foi atualizada. |
| Mudança de endereço, horário, motorista ou equipamento | Preservar a cotação aceita. Confirmar o encerramento da tentativa anterior e abrir nova cotação com trajeto válido. Obter aceites necessários antes de assumir diferença. |
| Serviço termina cedo/tarde, exigindo volta ou continuação | Confirmar se o trecho subsequente depende do anterior, verificar capacidade e fim do plantão. Cotar espera por minuto/hora e comparar com uma nova corrida. Horas de espera entram no custo, no limite e na renda dos dois profissionais. |
| Cancelamento incerto ou após embarque | Marcar verificação e impedir nova atribuição. Contatar partes, consultar eventos, recibo e PSP pelo identificador anterior. Registrar o custo devido inclusive quando o serviço subsequente foi cancelado; custo zero exige evidência. Resolver no painel e devolver apenas o montante cabível. |
| Diferença de cobrança, disputa ou falha de pagamento | Conciliar serviço e trecho em livros próprios, comparar limite, tarifa aceita, recebedor e extrato. Confirmar reembolso parcial e comissão revertida em centavos. Em timeout consultar a operação original antes de tentar novamente. O financeiro aprova e registra o ajuste. |
| Localização exposta ou incidente de segurança | Restringir imediatamente acesso, parar novas ofertas afetadas, preservar evidências mínimas e encaminhar ao responsável. Atender a emergência pelo procedimento local; manter canal humano e suporte às viagens já abertas. Registrar alcance, prazo, responsável e verificação da correção antes da retomada. |

**Passageiro não vê o carro ou a tela demora a mudar (DM-06).** 1. Em `/admin`, "O que está ligado", confira as telas ao vivo e o sinal de posição. 2. Em `/admin/corridas/liberacao`, "Carro no mapa desde o aceite" mostra se vale e até quando; desligado, o carro só aparece após o embarque, como previsto. 3. Confira a regra do canal no SQL Editor:

```sql
select policyname, cmd from pg_policies where schemaname = 'realtime' and tablename = 'messages';
```

Sem a linha `ride_live_read`, rode `select private.install_ride_live_policy();` e confira o `true`. Enquanto isso as telas relêem a cada 5 s, sem perda. **Suspeita de posição vista por terceiro:** desligue a liberação (vale na hora) e a chave das telas ao vivo; depois rode `node scripts/check-ride-live-channel.mjs` no ensaio e confira se "Allow public access" está desligado no projeto.

Ao fechar o turno, confrontar pedidos, trechos, consentimentos, extras, recibos, repasses e ocorrências. Quem dirigiu, viajou, pagou ou dividiu a tarifa de um trecho não decide o dinheiro dele: outro administrador financeiro decide e executa a devolução, a contestação do emissor, a comissão em dinheiro, o dinheiro não confirmado, o repasse da parte patrocinada, o valor do voucher retido e o custo da viagem interrompida. Quem alugou um carro deixa aquela locação para outra pessoa também. Se houver só um, a decisão espera a segunda pessoa. A chegada ao local ou o término da viagem pode disparar uma atualização de previsão; o início, conclusão e pagamento do atendimento dependem de eventos do próprio serviço. [O16](operacao/16-rede-propria-de-motoristas.md) · [Portões de avanço](operacao/08-metricas-e-portoes.md#rede-direta)

Na revisão do dossiê, usar o fluxo autenticado de arquivos, a política de coleta da região e o expurgo por classe. A referência de protocolo no documento basta para associar o parecer; o revisor acessa a prova integral pelo controle designado, com horário e autoria registrados. Antes do primeiro despacho, conferir job de expurgo, links de curta duração, retirada de acesso na conclusão e uma avaliação em aparelho real. [Dossiê de motoristas](arquitetura/dossie-de-motoristas.md) · [Procedimento da homologação Asaas](arquitetura/asaas-sandbox-corridas.md)

Na mesa de cotação, cada solicitante informa só o ponto que lhe compete. O operador assume a solicitação antes de consultar os pontos necessários, mede metros e minutos por fonte autorizada e registra a referência. A medição expira em 30 minutos. Antes da cotação, o pagador vê valor, prazo e trecho; um trecho cancelado que precise de substituição recebe outra revisão, outra medição ou validade aplicável e novos aceites. A equipe preserva a tentativa anterior e o custo devido.

Na corrida agendada, a autorização das duas áreas precisa cobrir a chegada prevista, incluindo o tempo de aproximação após a atribuição. Antes de começar a aproximação e antes do embarque, o servidor verifica também a validade do motorista, a situação do serviço, as partes e a janela aceita. Se o atendimento mudar, o plantão contata passageiro e pagador, confirma o cancelamento do trecho comprometido e solicita nova medição e aceite. O endereço exato pertence ao caso de rota. A reserva do serviço permite conferir bairro quando a solicitação contém esse dado. Uma mudança de número, complemento ou ponto de acesso comunicada pelas partes requer conferência humana e nova cotação. Para quem já embarcou, o plantão coordena a chegada segura e preserva os custos efetivos.

Ao abrir o piloto real, verificar o orçamento e a janela em `private.ride_pilot` e a cobertura em `private.ride_coverage`. Registrar o custo de plantão e os demais compromissos externos no orçamento antes de criar viagens. Cada trecho reserva uma vez o preço autorizado deduzível do teto. A pausa impede novas inclusões e compromissos e preserva o atendimento de quem já está em trânsito. O painel de medição fica em `/admin/corridas/piloto`. Encerrar uma observação grava quem encerrou (`closed_by`, e `ride.observation_closed` em `audit_log`). Nas encerradas antes desta regra, o autor fica vazio.

### Plantão humano e protocolos da rede direta

Antes de cada janela, a operação confirma quem terá acesso ao painel como titular e suplente, testa com a equipe o telefone ou e-mail de trabalho e registra a referência da verificação no backend. Vincular o canal a `private.ride_coverage` por `private.ride_support_channels`, com o nome público da equipe e as horas exatas em São Paulo. Um contato institucional já usado pelo WorkEasy pode ser reaproveitado após essa confirmação. Sem dois perfis ativos de operação, uma janela que abranja a corrida e um canal verificado, o servidor bloqueia a contratação real e a atribuição do motorista. No ensaio, use apenas identidades e contatos fictícios.

O participante escolhe **Pedir ajuda com o trecho** para consultar a equipe de plantão, o contato, o horário e os protocolos que abriu. Fora do plantão, a interface informa a próxima janela configurada quando houver. Abrir um pedido registra um protocolo mesmo sem equipe online. O operador acompanha em `/admin/corridas` os pedidos de ajuda, recibos incompletos e viagens que entraram em revisão após exclusão de conta. Assumir o protocolo vincula o responsável escalado. Na troca de turno, o novo titular ou suplente assume os casos do operador que saiu.

Para encerrar, registrar o desfecho estruturado após prestar atendimento, reagendar, verificar o custo, encaminhar a ocorrência ou confirmar duplicidade. Para encaminhamento, assegurar continuidade pelo canal responsável e preservar o protocolo na passagem de turno. O solicitante consulta o resultado no próprio trecho. Encerrar o protocolo não altera a viagem, o atendimento ou o livro financeiro. A conciliação e os ajustes seguem seus procedimentos e autorizações próprios. A equipe pode tratar os casos abertos durante uma pausa de novas corridas. A fila mostra todos os abertos e os 50 fechamentos mais recentes.

**Depois de restringir um motorista.** O sistema devolve para a busca as viagens aceitas que não começaram e tira o motorista das partidas de van que ainda não saíram. Isso vale para tudo o que a pessoa tinha aceitado dirigir, mesmo que a ocorrência tenha sido como passageira. Confira o que sobra:

1. **Viagem a caminho ou com o passageiro a bordo.** Ela não para sozinha. Fale com o passageiro e acompanhe pelo protocolo.
2. **Viagem que ficou com o motorista.** Em `/admin/auditoria`, filtre a entidade `ride_legs` e procure `ride.restricted_trip_kept`. Ela não pôde trocar de motorista, por exemplo porque já tem pagamento, e não vai começar. Avise o passageiro, que cancela pela tela dele, ajude com outra corrida e siga a conciliação.
3. **Van sem motorista.** Em `/admin/corridas/modalidades`, designe outro motorista para cada partida que mostra "sem motorista designado".
4. **Van que já saiu.** Se a hora da saída já passou, ela continua com o motorista e com a lista de passageiros, e a saída é marcada no nome dele. Fale com ele e acompanhe pelo protocolo. Se a van atrasou e ainda está parada, use "Retirar motorista" e designe outro.

**O que a pessoa restrita vê.** O motorista lê o motivo e o prazo, e recorre, em "Restrição da operação", na tela de dirigir e no painel completo. O pedido de veículo autônomo ou de locação que ela já tinha feito não é confirmado nem entregue até a restrição acabar; recusar ou cancelar continua possível.

**Quem não pode cuidar do caso.** Quem relatou, dirigiu ou viajou não assume a ocorrência nem decide o recurso; o recurso também não é decidido por quem restringiu. Se as duas pessoas da escala estiverem impedidas, coloque uma terceira na escala antes do prazo de retorno.

## Pagamento retido (sinais L07 e L08, DD240)

Com `escrow_enabled` ligada, o cliente paga na conta Asaas da plataforma e a parte do profissional sai por Pix, sozinha, depois que o cliente toca em "Confirmar que foi feito" ou depois de 7 dias sem reclamação.

**Não liga (DD257).** O Asaas respondeu por escrito em 31/12/2026 que não autoriza receber na conta da plataforma e repassar depois; o banco recusa com `setting_not_authorized`. O resto desta seção vale para um pagamento que já estivesse guardado e para o dia em que houver autorização por escrito e uma migração que tire a chave de `private.settings_not_authorized()`.

**O que se exigia antes de ligar.** Termos de Uso com a seção "Pagamento guardado até a confirmação" publicados (edição 2026-12-26 ou posterior), contador avisado de que o valor cheio passa pela conta da empresa, autorização de saque configurada no Asaas (DD232) e um serviço de teste de R$ 5,00 pago, confirmado e recebido em outra conta.

**Regra de caixa.** "Hoje" mostra quanto da conta é de clientes e profissionais. Nunca retire esse valor nem o use para tarifas ou estornos de outros serviços: sem saldo, o Pix falha.

**L07, confirmado e não enviado.** Consultar a última tentativa:

```sql
select o.payment_id, o.status, o.failure_reason, o.amount_cents, o.created_at, o.finished_at
from public.provider_payouts o where o.payment_id is not null order by o.created_at desc limit 20;
```

| O que aparece | O que fazer |
|---|---|
| Nenhuma linha | A chave Pix não foi cadastrada, o cartão ainda não foi creditado (cerca de 30 dias) ou a tarefa não roda. Conferir a tarefa `workeasy-held-payouts` e os registros da função `held-payouts` |
| `failed`, `key` | O banco recusou a chave. Falar com o profissional: `/pro/ganhos`, "Trocar a chave Pix". O envio volta sozinho |
| `failed`, `refused` | O Asaas recusou: em geral falta saldo na conta ou a autorização de saque negou. Ver o motivo nos registros da função. O sistema tenta de novo em 1 h, 2 h, 4 h, até 32 h |
| `failed`, `returned` ou `not_sent` | O Pix voltou, ou o pedido não chegou ao Asaas. O sistema tenta de novo nos mesmos intervalos |
| `failed`, `charge` | A cobrança no Asaas não bate com o banco (valor, situação ou devolução). Conferir no painel do Asaas antes de qualquer envio |
| `sent` há horas | O Asaas ainda não concluiu. O sistema acompanha; não envie outro Pix à mão |

Nunca pague à mão um serviço que tem envio em `requested` ou `sent`: o dinheiro sai duas vezes. Pagou à mão por outro motivo? O sistema não sabe e vai enviar: resolva a disputa ou desligue a tarefa antes.

**Cliente que não responde.** O valor sai sozinho 7 dias depois do serviço, com aviso 2 dias antes. Nada a fazer.

**L08, parado depois do prazo.** A liberação automática não aconteceu. Ver o motivo:

| Situação do atendimento | O que fazer |
|---|---|
| Pago ou em andamento | O profissional não marcou como feito. Falar com ele; ao marcar, o cliente ganha 7 dias para responder. Se o serviço não aconteceu, cancelar e devolver |
| Feito, com denúncia aberta do cliente contra o profissional | Resolver a denúncia em `/admin`. Descartada, o valor sai na hora seguinte. Se ela procede, devolver ao cliente |
| Feito, com o profissional suspenso | O valor fica até a suspensão acabar ou você devolver |
| Feito, e o segundo aviso não foi enviado (limite diário, canal fora do ar) | O sistema tenta de novo sozinho e só libera 1 dia depois de conseguir. Ver em `public.notifications` o modelo `confirmar_servico` do cliente; se nada sai, falar com o cliente e corrigir o canal |
| Feito, sem nada disso | Conferir a tarefa `workeasy-release-unanswered` e os registros do banco (`release_unanswered_jobs`) |

**Devolver ao cliente.** No painel do Asaas, na cobrança, como nos outros. Devolução parcial diminui a parte do profissional, na mesma proporção. Depois que o Pix saiu para o profissional, a devolução sai do caixa da plataforma.

**Desligar.** A chave só muda as cobranças novas. O que já está guardado continua a sair depois da confirmação.

## Corridas perto do limite (sinal L06, DM-14)

1. Abra `/admin/corridas/uso`: o item acima de 70% diz o que fazer.
2. **Mensagens ou aparelhos:** contrate o plano pago do banco. Depois, peça a troca dos limites em `private.ride_scale_signals`, por migração nova.
3. **Motoristas ou corridas:** peça a mudança da tabela da seção 11 de `docs/operacao/31-despacho-por-posicao-e-escala.md`. Leva dias, por isso o aviso chega antes.
4. **A tela não mostra ontem:** confira a tarefa `workeasy-ride-usage`. Para refazer um dia: `select private.ride_usage_rollup('AAAA-MM-DD');`. Repetir não soma em dobro.
