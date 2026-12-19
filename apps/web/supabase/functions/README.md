# Edge Functions

Contrato: `docs/ARQUITETURA.md` (seção "Edge Functions").

```
_shared/            regras puras (sem Deno.*, sem npm:), testadas com Vitest em test/functions
_runtime/           integração Deno: env, clientes Supabase, operações de banco reutilizadas
_test/              roda os testes de test/functions em Deno (npm run test:deno); não é publicado
<nome>/handler.ts   handler(req, deps): toda a lógica da função, com dependências injetadas
<nome>/index.ts     monta as dependências reais e chama Deno.serve
```

Respostas: `{ "ok": true, "data": ... }` ou `{ "ok": false, "error": { "code", "message", "details?" } }`.

## Verificar

```bash
deno check --config supabase/functions/deno.json supabase/functions/*/index.ts
(cd supabase/functions && deno lint)
npx vitest run test/functions
npx eslint test/functions --max-warnings 0   # supabase/functions é do Deno e está fora do eslint
npm run test:deno                            # os mesmos testes de test/functions, em Deno (_test/deno.json)
npm run test:e2e-functions                   # ponta a ponta no edge-runtime com APIs falsas (RUNBOOKS)
```

O `--config` é necessário: a partir da raiz do app, sem ele o Deno usa o
`package.json` e não acha os pacotes `npm:` das funções.

## Rodar localmente

Com a stack local de pé (`supabase start`) e `supabase/functions/.env` preenchido a partir de `.env.example`:

```bash
supabase functions serve --env-file supabase/functions/.env
```

`asaas-webhook` e `notify-dispatch` não recebem JWT de usuário: `verify_jwt = false`
para essas duas já está em `supabase/config.toml` (e o `supabase functions serve` local
herda essa configuração). Cada uma confere o próprio segredo no código
(`asaas-access-token` e `x-cron-secret`).

Cobranças e ativação de recebimento (`charges-create`, `asaas-onboard`) exigem
conta de prestador aprovada pelo admin (e ao menos uma ocupação aprovada). Em
`charges-create` o pagador é um cliente do CRM: o corpo envia só `provider_client_id`
(e nunca `customer`); CPF/CNPJ, nome, e-mail e telefone vêm do registro do cliente.

A função `subscriptions-manage` aceita somente cancelamentos de renovações anteriores. A ação `subscribe` retorna 409 para clientes antigos. Não há venda de assinatura nem teste grátis.

Em `payments-create`, cada atendimento intermediado elegível usa a comissão aceita de 10% sem teto. O repasse é o preço menos a comissão truncada em centavos. A Work Easy arca com a tarifa de processamento desse repasse. No Asaas da plataforma, assine também os eventos `PAYMENT_PARTIALLY_REFUNDED` e `PAYMENT_REFUNDED` para conciliar estornos. A função lê a cobrança no Asaas e o banco recalcula a comissão sobre o saldo após os estornos concluídos. Divergências entram na fila de conferência de pagamentos. As cobranças diretas de clientes próprios não têm comissão.

Exemplos (`$JWT` é o access token de um usuário logado; `$ANON` a chave publicável):

```bash
BASE=http://127.0.0.1:54321/functions/v1
H=(-H "Authorization: Bearer $JWT" -H "apikey: $ANON" -H 'Content-Type: application/json')

curl "${H[@]}" -d '{"name":"Ana","email":"ana@example.com","cpf_cnpj":"52998224725","birth_date":"1990-05-10","mobile_phone":"11987654321","income_value_cents":500000,"address":"Rua A","address_number":"10","province":"Pinheiros","postal_code":"05422000"}' $BASE/asaas-onboard
curl "${H[@]}" -d '{"booking_id":"<uuid>","method":"pix","cpf_cnpj":"52998224725"}' $BASE/payments-create
curl "${H[@]}" -d '{"quote_id":"<uuid>","method":"boleto","provider_client_id":"<uuid de um cliente do CRM com cpf_cnpj>"}' $BASE/charges-create
curl "${H[@]}" -d '{"booking_id":"<uuid de um atendimento cancelado>"}' $BASE/payments-void
curl "${H[@]}" -d '{"action":"cancel"}' $BASE/subscriptions-manage
curl "${H[@]}" -X POST $BASE/account-export
curl "${H[@]}" -d '{"confirm":"EXCLUIR"}' $BASE/account-delete
curl "${H[@]}" -d '{"text":"Tem um vazamento embaixo da pia, preciso hoje"}' $BASE/request-assist
# só administrador ($JWT de um admin); nunca testada no Asaas real: primeiro dry_run no sandbox (RUNBOOKS, "Re-registrar o webhook das subcontas")
curl "${H[@]}" -d '{"provider_id":"<uuid>","dry_run":true}' $BASE/asaas-webhooks-sync

curl -H "asaas-access-token: $ASAAS_WEBHOOK_TOKEN" -H 'Content-Type: application/json' \
  -d '{"id":"evt_teste_1","event":"PAYMENT_RECEIVED","payment":{"id":"pay_xxx","dueDate":"2026-10-19"}}' $BASE/asaas-webhook
curl -H "x-cron-secret: $CRON_SECRET" -H 'Content-Type: application/json' -d '{"limit":20}' $BASE/notify-dispatch
curl -X POST -H "x-cron-secret: $CRON_SECRET" $BASE/background-check-purge
```

No sandbox do Asaas, configure o webhook da conta raiz (Integrações → Webhooks)
apontando para `<SUPABASE_URL>/functions/v1/asaas-webhook` com o mesmo
`ASAAS_WEBHOOK_TOKEN` (32 a 255 caracteres). As subcontas criadas por
`asaas-onboard` recebem o webhook sozinhas, com a URL `...?acct=<provider_id>` e um
token derivado só daquele prestador; para testar à mão, calcule-o com
`deriveSubaccountToken` (`_shared/secrets.ts`). O webhook confere cada cobrança no
Asaas antes de agir, então no sandbox o `payment.id` do exemplo acima precisa
existir na conta.

## Templates de notificação

Os nomes e a ordem das variáveis de `notifications.params` estão em
`_shared/notifications.ts` (`TEMPLATES`). Cada template precisa ser aprovado
no WhatsApp Manager com o mesmo nome, idioma `pt_BR` e as variáveis nessa ordem.
Chaves terminadas em `_cents` viram valor em reais; em `_at`, data e hora de São Paulo.

São 10 modelos. O mais novo é `pedido_novo` (24/11/2026): avisa o prestador de um pedido
que ele pode responder, com duas variáveis (`occupation_name`, `neighborhood_name`),
preenchidas por `_shared/notification-context.ts` a partir de `params.request_id`.

`PRO_GRACE_DAYS` é reserva: a carência do Pro vem de `platform_settings.pro_grace_days`
(a mesma chave do job de expiração), e a variável só vale quando a chave não pode ser lida.

As cobranças de transporte no projeto isolado de homologação usam chaves e webhooks dedicados. A implantação, a emissão e a recuperação estão no [runbook do Asaas Sandbox de corridas](../../docs/arquitetura/asaas-sandbox-corridas.md).

O adaptador da rede direta para Pix e split individual exige projeto live, liberação comercial por corredor e habilitação explícita no backend. A operação e o desligamento de novas emissões estão no [runbook de cobrança dos trechos da rede direta](../../docs/arquitetura/asaas-producao-corridas.md).
