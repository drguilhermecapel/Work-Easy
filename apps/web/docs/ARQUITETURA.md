# Arquitetura do MVP

Contrato técnico do backend e do frontend do WorkEasy. Banco, funções de servidor
e telas seguem este documento; uma mudança de contrato muda este arquivo no
mesmo commit.

A seção [Mobilidade opcional dos prestadores](#mobilidade-opcional-dos-prestadores) especifica uma extensão proposta em 27/11/2026.

Princípios:

- **O servidor decide.** Toda regra de negócio que protege alguém (quem vê o
  quê, trava trabalhista, comissão, avaliação só após pagamento) mora no banco
  (RLS, funções `security definer`, triggers) ou numa Edge Function. A tela só
  reflete.
- **Catálogo é dado.** A política de cada ocupação (`catalog/policies.json`)
  vira a tabela `occupation_policies` e é aplicada pelo banco.
- **Nada de segredo no cliente.** O app só conhece a URL do Supabase e a chave
  publicável (`sb_publishable_…`), que é pública por desenho e depende de RLS.
  Chaves secretas (service role, Asaas, WhatsApp, Resend, IA) ficam nas Edge
  Functions.
- **Recursos sensíveis desligados por padrão.** `platform_settings.commission_enabled` começa `false` e
  depende de parecer jurídico. `platform_settings.escrow_enabled` (pagamento retido) não liga: o Asaas não
  autoriza (DD257). `platform_settings.receiving_accounts_enabled` começa `false`: o dono abre (DD258).
- **Modo demonstração continua funcionando.** Sem `VITE_SUPABASE_URL`, o app
  roda com os dados fictícios atuais (rotas de demonstração intactas).
- **Sem alegações sem lastro.** O teste `test/claims-guard.test.ts` continua
  valendo para todo texto novo.

## Pastas

```
supabase/
  config.toml                 configuração do projeto local
  migrations/                 SQL versionado (um arquivo por domínio, em ordem)
  seed.sql                    gerado: catálogo + bairros, para desenvolvimento (não editar à mão)
  catalog.sql                 gerado: o mesmo catálogo, aplicado em produção pelo deploy-supabase.yml
  tests/database/*.test.sql   pgTAP: RLS, triggers, funções
  functions/
    _shared/                  lógica pura (sem APIs do Deno), testada com Vitest
    _runtime/                 integração Deno: env, clientes Supabase e Anthropic
    _test/                    roda os testes de test/functions em Deno (npm run test:deno); não é publicado
    <nome>/handler.ts         toda a lógica da função, com dependências injetadas
    <nome>/index.ts           monta as dependências reais e chama Deno.serve
scripts/
  generate-seed.mjs           catalog/*.json + data/neighborhoods.json → supabase/seed.sql e supabase/catalog.sql
  prerender.mjs               páginas estáticas de SEO + sitemap (fase 3)
  check-*.mjs                 verificadores do CI e da publicação (tamanho, segredos, cabeçalhos, loja, deep links, catálogo)
  e2e-functions.mjs           ponta a ponta das Edge Functions no edge-runtime local (npm run test:e2e-functions)
lib/
  supabase.ts                 cliente único (ou null no modo demonstração)
  database.types.ts           gerado por `supabase gen types typescript` (banco local; `npm run db:types`)
  errors.ts                   tradução de erros do banco para mensagens em pt-BR
  staticHandoff.ts            troca do HTML pré-renderizado pela tela do React (ver "Troca do HTML estático")
services/                     acesso a dados por domínio (funções tipadas)
config/features.ts            flags de build e de runtime
pages/<área>/...              telas novas por área (pro, cliente, admin, cuidado, conta)
```

## Variáveis de ambiente

| Variável | Onde | Uso |
|---|---|---|
| `VITE_SUPABASE_URL` | app (pública) | URL do projeto; vazia = modo demonstração |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | app (pública) | chave publicável |
| `VITE_CONCIERGE_WHATSAPP` | app (pública) | número da operação concierge, só dígitos com DDI (ex.: 5511999999999) |
| `VITE_SITE_URL` | app (pública) | URL canônica para SEO (ex.: https://workeasy.com.br); também decide quais links abertos no app nativo são nossos (`platform/deepLinks.ts`) |
| `VITE_STORE_BUILD` | app (pública) | `android` ou `ios` em build feito para loja: sem venda do Pro no app e sem a linha Cuidado (menu e rotas). Vazia nos demais |
| `VITE_LOGIN_METHODS` | app (pública) | abas de login: `email`, `phone` ou `email,phone` (padrão) |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions | já injetada pelo Supabase |
| `ASAAS_API_KEY` | Edge Functions | chave da conta raiz da plataforma |
| `ASAAS_BASE_URL` | Edge Functions | obrigatória em produção, sem padrão (ausente = funções de pagamento respondem 503; o sandbox é recusado): `https://api.asaas.com/v3`. Fora de produção, padrão `https://api-sandbox.asaas.com/v3` |
| `ASAAS_WEBHOOK_TOKEN` | Edge Functions | token que o Asaas envia no cabeçalho `asaas-access-token` |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Edge Functions | WhatsApp Cloud API; ausentes = mensagens marcadas `skipped` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Edge Functions | e-mail transacional; ausentes = `skipped` |
| `ANTHROPIC_API_KEY` | Edge Functions | IA opcional (fase 3); ausente = função responde 503 |
| `CRON_SECRET` | Edge Functions | protege funções chamadas pelo agendador |
| `PRO_GRACE_DAYS` | Edge Functions | reserva de `platform_settings.pro_grace_days`, que é a fonte única da carência do Pro (o job de expiração e o webhook leem a chave do banco). Só vale quando a chave não pode ser lida (padrão 0, máximo 60) |
| `ASSIST_HOURLY_LIMIT` | Edge Functions | chamadas do assistente por usuário em qualquer janela de 60 minutos, num limite só para `request-assist`, `quote-assist` e `care-summary` (padrão 10; 0 desliga os três) |
| `APP_ENV` | Edge Functions | `production` (padrão quando `SITE_URL` é um endereço público e a variável não existe), ou `development`, `staging`, `test`. Qualquer outro valor conta como produção. Em produção: `ASAAS_BASE_URL` obrigatória, sandbox recusado, localhost fechado no CORS |
| `ALLOW_DEV_ORIGINS` | Edge Functions | `true` libera `http://localhost:3000` e `http://127.0.0.1:3000` no CORS fora de produção; já vale com o Asaas sandbox; em produção é ignorado |

`claims-guard` passa a reprovar no código do cliente: `service_role`,
`SERVICE_ROLE`, `sb_secret_`, `ASAAS_API_KEY`, `WHATSAPP_TOKEN`,
`RESEND_API_KEY`, `ANTHROPIC_API_KEY`.

## Banco de dados

Postgres 15+ do Supabase. Extensões: `btree_gist`, `pg_cron` (agendamentos),
`pg_net` (chamar funções). Dinheiro em centavos (`integer`, `*_cents`). Datas em
`timestamptz`; regras por semana usam o fuso `America/Sao_Paulo` e a semana ISO
(segunda a domingo). Todas as tabelas têm RLS ligada; nenhuma tabela fica sem
política explícita.

### Tipos (enums)

```
user_role:            client | provider            (admin é tabela à parte)
provider_status:      draft | pending_review | approved | suspended
registry_status:      not_required | informed | confirmed | rejected
document_status:      submitted | accepted | rejected | purged
verification_step:    documento_selfie | cadastro_fiscal | registro_profissional | antecedentes
                      | certificado_curso | cnh | licenca_orgao | seguro_rc
billing_model:        comissao_primeiro_servico | so_assinatura | sob_consulta_juridica
provider_kind:        autonomo | autonomo_ou_empresa | somente_empresa_licenciada
price_unit:           hora | dia | servico | m2 | sessao | plantao | mes | projeto | km | pacote
                      | pagina | palavra | aula | evento | visita
service_location:     domicilio | online | estabelecimento | empresa_cliente | externo
request_status:       open | matched | closed | canceled
proposal_status:      sent | accepted | declined | withdrawn
booking_status:       requested | accepted | paid | in_progress | completed | released | canceled | disputed
booking_origin:       platform | own
payment_status:       pending | confirmed | received | held | released | refunded | failed | canceled
payment_method:       pix | credit_card | boleto | undefined
quote_status:         draft | sent | accepted | declined | expired
plan_code:            free | pro
subscription_status:  pending | trialing | active | past_due | canceled
notification_channel: whatsapp | email | push
notification_status:  queued | sending | sent | failed | skipped
shift_status:         open | offered | assigned | checked_in | completed | canceled | no_show
consent_purpose:      terms | privacy | marketing | background_check | location | age_declaration
data_request_kind:    export | delete
```

### Tabelas por domínio

Colunas listadas sem `created_at timestamptz default now()`, que toda tabela tem. Os nomes
curtos de migração usados abaixo (`01_identity.sql`, `05_bookings.sql` etc.) são os arquivos
`supabase/migrations/202610190000NN_<nome>.sql` e `202610220000NN_<nome>.sql` (12 e 13) da primeira rodada; as migrações seguintes são
citadas pelo número completo (109 arquivos em 25/11/2026).

**Identidade** (`01_identity.sql`)

- `profiles` (`id uuid pk → auth.users on delete cascade`, `full_name text`,
  `phone text`, `role user_role not null default 'client'`, `city text default 'São Paulo'` (até 120 caracteres),
  `deleted_at timestamptz`). Criado por trigger em `auth.users` (insert). O `phone` do
  perfil é informativo e digitado pelo usuário: o trigger só o preenche com o telefone
  do Auth (`auth.users.phone`), nunca com o `phone` do metadado do cadastro, e as
  notificações **não** o usam (ver Notificações).
- `admins` (`user_id uuid pk → profiles`). Só a service role escreve.
- Funções: `is_admin() returns boolean` (stable, security definer, olha `admins`
  com `auth.uid()`); `is_provider_approved(uuid)`.
- Regra: o usuário atualiza o próprio perfil, exceto `role`, `deleted_at` e `id`
  (trigger rejeita mudança desses campos fora da service role). `role` muda só
  por `become_provider()`. Conta encerrada (`deleted_at` preenchido) não preenche o perfil
  de novo, nem a página profissional (`private.guard_provider_update`), nem enquanto o login espera para ser
  removido (migração `20261231124001`).

**Catálogo** (`02_catalog.sql`)

- `areas` (`slug text pk`, `name`, `description`, `icon`, `sort int`).
- `occupations` (`slug text pk`, `area_slug → areas`, `name`, `synonyms text[]`).
- `occupation_policies` (`occupation_slug pk → occupations`, `regulated bool`,
  `regulator_body`, `registry_name`, `legal_basis`, `verification verification_step[]`,
  `background_check bool`, `billing billing_model`, `rating_ranking bool`,
  `labor_lock bool`, `provider_type provider_kind`, `audience_minors bool`,
  `price_units price_unit[]`, `locations service_location[]`, `notes text`,
  `confidence text check in ('conferido','a_confirmar')`, `sources text[]`).
- `neighborhoods` (`id uuid pk`, `city text`, `name text`, `slug text unique`,
  `zone text`). Semente: os 96 distritos de São Paulo e as outras 38 cidades da região metropolitana
  (`data/neighborhoods.json`, DD246).
- Mudança do catálogo à mão: quando um administrador, na própria sessão, cria, muda ou apaga uma linha de
  `areas`, `occupations`, `occupation_policies` ou `neighborhoods`, o banco grava `catalog.created`,
  `catalog.changed` ou `catalog.removed` em `audit_log` (`private.audit_catalog_write`, migração
  `20261231124001`). A publicação de `supabase/catalog.sql` não grava linha: o histórico dela é o
  repositório (DD05). Detalhes em `docs/arquitetura/admin.md`, seção 4.
- `platform_settings` (`key text pk`, `value jsonb`, `internal bool default false`
  (chave interna: só admin lê), `updated_at`). Chaves:
  `commission_enabled` (false), `commission_bps` (1200), `escrow_enabled` (false; não liga, DD257), `receiving_accounts_enabled` (false, DD258),
  `pro_price_cents` (4900), `proposal_limit` (3), `labor_lock_days_per_week` (2) e, da migration 12,
  `commission_cap_cents` (15000: teto da comissão; 0 = sem teto), `free_proposals_per_month` (5:
  propostas novas por mês civil de São Paulo no plano grátis; 0 = sem limite) e `pro_trial_days`
  (30: dias de Pro grátis na primeira assinatura; 0 = sem teste, no máximo 90). `admin_set_setting`
  checa a faixa das três (ver Administração) e a tela de configurações tem campo para cada uma.
  Valor ilegível volta ao padrão da regra (teto 0, limite 5, teste 0).
- Canal privado `ride:<trecho>:<marca>` (DM-06): posição e estado da corrida em andamento, só para as duas pessoas dela;
- `user_inbox` (`user_id`, `topic`, `revision`, `updated_at`; FD-07): avisa as telas da pessoa que algo mudou. Só ela lê;
  ninguém escreve pela API. Detalhes em `docs/arquitetura/infra.md`, "Telas ao vivo".
- RLS: leitura pública (anon e authenticated) de catálogo, bairros e das chaves
  de `platform_settings` que não são internas. Escrita só por `admin_set_setting` (admin) e pela
  service role: o papel `authenticated` não tem insert, update nem delete nessa tabela
  (migração `20261109400001`).

**Prestadores** (`03_providers.sql`)

- `providers` (`id uuid pk → profiles`, `display_name`, `slug text unique` (página
  própria), `bio`, `avatar_path` (até 300 caracteres), `status provider_status default 'draft'`,
  `plan plan_code default 'free'`, `base_neighborhood_id → neighborhoods`,
  `accepts_platform_requests bool default true`).
- `provider_occupations` (`provider_id`, `occupation_slug`, `is_primary bool`,
  `registry_number text`, `registry_uf char(2)`, `registry_status registry_status`,
  `approved bool default false`, pk (`provider_id`, `occupation_slug`)). Trigger: se a
  política exige registro, `registry_status` começa `informed` (com número) ou bloqueia
  sem número; caso contrário `not_required`. Só admin passa para `confirmed`/`rejected`, com uma exceção: um
  número que a equipe já recusou para a pessoa naquele serviço volta `rejected` (ver "Número recusado").
  **Aprovação por ocupação:** uma ocupação só aparece na busca e na página pública, só
  recebe pedidos (`open_requests_for_me`), só aceita proposta e só é agendável
  (`book_direct`) quando `approved` é verdadeiro **e** o registro não está `rejected`
  (`private.offers_occupation`). Pela API, a ocupação nasce `approved = false` (o valor
  enviado é ignorado), não pode ser mudada pelo dono, não pode ser incluída com o
  cadastro em análise (`pending_review`) ou suspenso, e trocar o número ou a UF do registro volta a
  exigir aprovação. `admin_set_provider_status('approved')` aprova, na
  primeira aprovação (vindo de `draft` ou `pending_review`), só as ocupações que já cumprem a
  mesma regra de `admin_set_occupation_approval` (documento `accepted` para cada passo da
  política da ocupação e registro não `rejected`), e grava no `audit_log` quais entraram
  (`occupations_approved`). As demais, e as incluídas depois, são aprovadas uma a uma por
  `admin_set_occupation_approval`. Reativar um prestador suspenso não aprova nada. A regra dos
  passos mora em `private.occupation_missing_steps(provider, ocupação)`, usada pelas duas funções.
  **A aprovação segue os documentos:** quando um documento `accepted` deixa de estar aceito
  (rejeitado por `admin_review_document(…, false, motivo)` ou apagado), o trigger
  `provider_documents_revoke_approvals` (`private.revoke_approvals_of_lost_document`) volta
  `approved = false` nas ocupações aprovadas do prestador cuja política pede o passo desse
  documento e que nenhum outro documento `accepted` cobre, e grava um `occupation.approval_revoked`
  no `audit_log` por ocupação (`document`, `step`, `cause` = `document_rejected` ou
  `document_removed`). Aceitar o documento de novo não devolve a aprovação: ela volta só por
  `admin_set_occupation_approval`. A ocupação sai da busca e da página pública na hora.
  **Rejeitar o registro também retira a aprovação:** quando `registry_status` passa a `rejected`,
  por qualquer escritor, o trigger `provider_occupations_rejection_revokes_approval` (migração
  `20261109400002`) põe `approved = false`. Não grava `occupation.approval_revoked`: a rejeição
  já fica em `registry.status`. Para aprovar de novo, `admin_set_occupation_approval` recusa
  enquanto o registro estiver `rejected`.
  **A aprovação é do número que a equipe viu** (migração `20261231123001`): trocar o número ou a UF de um
  registro conferido, ou de uma ocupação aprovada com o registro só informado, põe `approved = false`, volta o
  registro a `informed` e encerra o que estava em aberto com a aprovação anterior
  (`private.on_occupation_unapproved`: propostas enviadas são retiradas e pedidos de horário sem resposta são
  cancelados; atendimento já aceito não muda). O gatilho `provider_occupations_90_unapproved` não tem lista de
  colunas, porque quem tira a aprovação é outro gatilho (`private.apply_registry_rule`), não o comando da pessoa. Um
  serviço que muda de nome no catálogo é o mesmo serviço: a aprovação e o que estava em aberto continuam. Decisões da
  equipe sobre a mesma pessoa, tomadas ao mesmo tempo, esperam uma pela outra (`private.lock_registration`).
  **Número recusado continua recusado** (mesma migração): `private.registry_refusals` guarda, por pessoa e
  serviço, os números que a equipe recusou. Espaço, ponto, maiúscula, zero à esquerda, o nome do conselho antes do
  número e a sigla do próprio estado depois dele (menos `TO`, que também é a categoria do terapeuta
  ocupacional) não fazem outro número (`private.registry_key`), e o número escrito sem a
  UF, antes ou agora, também conta (`private.registry_same`). Informado de novo, mesmo depois de a pessoa tirar o serviço do cadastro e escolher outra vez, o número entra `rejected`. Outra decisão de
  `admin_set_registry_status` sobre o mesmo número apaga a recusa. Nenhum papel da API lê a tabela. As linhas saem
  na exclusão da conta (gatilho `registry_refusals_forget`, em `profiles.deleted_at`, e em cascata com o prestador).
  **Sem política, sem aprovação (falha fechada):** uma ocupação sem linha em `occupation_policies`
  não pode ser incluída (`become_provider` e a inclusão pelo prestador falham no trigger de
  registro, com qualquer escritor), nem aprovada: `admin_set_occupation_approval(…, true)` recusa
  e a primeira aprovação do prestador não a aprova. O erro é `not_allowed` com `detail 'policy
  missing'` (o do contrato mais próximo: a ocupação não pode ser tomada nem aprovada).
  `private.occupation_missing_steps` devolve vazio sem política, por isso quem a chama confere
  antes `private.occupation_has_policy`. `scripts/generate-seed.mjs` recusa um catálogo com
  ocupação sem política, para o seed dar uma política a toda ocupação.
- `provider_neighborhoods` (`provider_id`, `neighborhood_id`, pk composta). Desde a DD246 não limita nada: quem disse onde
  está (`providers.base_neighborhood_id`) atende a região inteira (`private.provider_serves`), e `private.place_order` mostra e
  avisa primeiro quem está mais perto.
- `provider_documents` (`id`, `provider_id`, `step verification_step`,
  `storage_path`, `status document_status default 'submitted'`, `reviewed_by`,
  `reviewed_at`, `expires_at date`, `rejection_reason`). Arquivos no bucket
  privado `provider-documents/<provider_id>/...` (RLS de storage: dono e admin leem; ninguém envia direto:
  só a função `provider-document-upload` grava (service role, migração `20261118100001`), e grava também a linha da tabela: a API não tem INSERT em `provider_documents` (migração `20261231123001`); **não há UPDATE**, então todo envio é um arquivo novo e um
  documento novo; o dono só apaga o arquivo de um documento enquanto o prestador está em `draft` e
  o documento está `submitted` (migração `20261109400003`, que vale também para o objeto no
  Storage). Depois de `submit_provider_for_review` ou de qualquer revisão, o arquivo fica travado
  para o dono. Arquivo sem linha em `provider_documents` (envio que falhou) segue removível pelo
  dono; admin apaga qualquer um).
  `admin_review_document(accept)` exige que o arquivo exista no bucket. A foto é preparada no
  navegador antes do envio (`lib/imageMetadata.ts`): metadados saem, há limite de 10 MB, HEIC vira
  JPEG, WebP vira JPEG quando o navegador não grava WebP, e o tipo vem dos bytes. PDF vai sem
  tratamento. No servidor, `provider-document-upload` confere o tipo pelos bytes, recusa HEIC (415 `heic_not_supported`) e remove de novo o metadado antes de gravar; não há outro caminho para o bucket.
- `services` (`id`, `provider_id`, `occupation_slug`, `title`, `description`,
  `price_min_cents`, `price_max_cents`, `unit price_unit`, `duration_minutes`,
  `active bool`). Trigger: `unit` deve estar em `price_units` da política. Até 200 preços por
  prestador (`invalid_input`, `detail 'too many services'`; gatilho `services_limit`).
- `availability` (`id`, `provider_id`, `weekday smallint 0-6` (0 = domingo),
  `start_time time`, `end_time time`, check `start_time < end_time`).
- `time_off` (`id`, `provider_id`, `period tstzrange`).
- `provider_clients` (`id`, `provider_id`, `client_id uuid null → profiles`,
  `name`, `phone`, `email`, `notes`, `origin booking_origin`, unique (`id`, `provider_id`)).
  O CRM do Pro. **`client_id` e `origin` são do servidor:** o prestador (API) só escreve
  `name`, `phone`, `email`, `notes` (grants por coluna + trigger `guard_provider_client`);
  só `private.ensure_provider_client` (security definer, chamada por `book_direct` e
  `accept_proposal`) preenche `client_id` com `origin = 'platform'`. Entradas do CRM do
  mesmo prestador com o mesmo telefone (só dígitos) ou o mesmo e-mail são a mesma pessoa
  para a trava trabalhista.
- Funções:
  - `become_provider(p_display_name text, p_slug text, p_occupation text, p_registry_number text default null, p_registry_uf text default null)`
    cria `providers` (status `draft`) e `provider_occupations` primária (não aprovada) e
    muda `profiles.role`. Slug já usado → `slug_taken`.
  - `submit_provider_for_review()` → `pending_review` se os passos obrigatórios da
    política (`verification`) têm documento `submitted`/`accepted` **com o arquivo
    enviado ao bucket** (registro sem arquivo não conta).
  - `search_providers(p_occupation text, p_neighborhood uuid default null, p_limit int default 20, p_offset int default 0, p_scope text default 'any', p_radius_km int default null)`
    retorna prestadores `approved` com a ocupação aprovada e sem registro `rejected`
    no lugar pedido por `p_scope` (DD252): `any` ("Tanto faz", o padrão: o bairro só ordena, DD246),
    `place` (só quem é do bairro, ou o marcou) ou `radius` (até `p_radius_km` km, de 1 a 200, entre os centros
    dos dois lugares; sem coordenada, o mesmo lugar ou a mesma zona). `place` e `radius` pedem `p_neighborhood`:
    `provider_id, display_name, slug, bio, avatar_path, rating_avg, rating_count, price_min_cents, price_max_cents, unit, registry_status,
    is_primary, main_occupation, other_occupations, place_name, distance_km`. Cada pessoa aparece uma vez.
    Ordem: o lugar pedido, quem tem a ocupação como principal, a distância (só em `radius`) e, no empate, se `rating_ranking` da ocupação é true, por média de nota (com pelo
    menos 3 avaliações) e depois nome; se false, por `md5(provider_id::text || data de São Paulo)`
    (ordem estável no dia, sem ranking por nota) e `rating_*` vem nulo.
  - `start_provider(..., p_others text[] default null)` e `save_my_occupations(p_primary text, p_others text[], p_registries jsonb)`
    gravam a profissão principal e os outros serviços juntos (DD252): `provider_occupations` é N:N, com
    `is_primary` e no máximo uma principal por prestador (`provider_occupations_one_primary`). Até 10 serviços
    (`too_many_services`; o banco conta de novo no fim da transação tudo o que a própria pessoa inclui, gatilho
    `provider_occupations_limit`); a principal repetida entre os outros é ignorada; a ocupação nova entra sem aprovação e a
    retirada leva os preços dela e recolhe propostas e pedidos de horário sem resposta. `save_my_occupations` só vale
    em rascunho ou aprovado (`not_allowed`).
  - `occupations.is_active = false`: o serviço saiu do catálogo (DD252). O que existe continua; pedido, cadastro ou
    lista de espera novos são recusados com `service_retired`.
  - `occupations.merged_into`: o serviço virou parte de um principal (DD253; `"into"` em `catalog/areas.json`). Pedido e
    lista de espera novos com o nome antigo são gravados no principal; cadastro continua recusado (`service_retired`),
    porque o principal pode pedir outros documentos. No fim da transação que grava a coluna,
    `private.move_merged_occupation` leva ao principal pedidos abertos, listas de espera, perfis e preços na mesma
    unidade; a aprovação só vai junto quando não falta documento, e atendimentos e pedidos encerrados não mudam.
  - `get_provider_page(p_slug text)` → dados públicos da página própria
    (prestador aprovado): perfil, ocupações aprovadas com status de registro, serviços
    ativos dessas ocupações, disponibilidade, avaliações publicadas (se a política permitir).
  - `slug_available(p_slug text) returns boolean` (anon e authenticated, `security definer`):
    `true` só se o endereço é um slug válido (até 80 caracteres) e **nenhum** prestador o usa,
    aprovado ou não (rascunho e suspenso seguram o endereço). Responde só sim ou não, sem dizer
    quem é o dono. O cadastro do prestador usa essa função no botão “Verificar”.
- RLS: prestador lê e escreve o que é seu; público lê só por `search_providers`,
  `get_provider_page` e `slug_available` (as tabelas em si não são abertas ao anon); admin lê tudo.

**Pedidos e propostas** (`04_marketplace.sql`)

- `requests` (`id`, `client_id → profiles`, `occupation_slug`, `neighborhood_id`,
  `description text check length between 10 and 2000`, `preferred_dates text`,
  `urgent bool`, `status request_status default 'open'`, `expires_at default now()+7d`).
  O texto (`description`) fica como está enquanto há proposta enviada ou aceita, enquanto há uma chamada com preço
  fechado no ar e depois que alguém fica com o serviço (`invalid_transition`): o profissional responde ao serviço como
  ele foi descrito. O `id` do pedido não muda. Conta encerrada não abre nem reescreve pedido (`not_allowed`), e o
  encerramento cancela os pedidos que ela tinha abertos (gatilho `profiles_cancel_requests`; migração `20261231121001`).
- `proposals` (`id`, `request_id`, `provider_id`, `price_cents`, `message`,
  `valid_until`, `status proposal_status default 'sent'`, unique (`request_id`,`provider_id`)).
  Trigger: no máximo `proposal_limit` propostas `sent`/`accepted` por pedido;
  pedido precisa estar `open`; prestador `approved`, com a ocupação e o bairro.
  Plano grátis: no máximo `free_proposals_per_month` propostas **criadas** por mês civil
  (`America/Sao_Paulo`), erro `free_proposal_limit`; retirar uma proposta não devolve a vaga,
  o plano Pro não tem limite e só chamadas da API (`anon`/`authenticated`, lidas por
  `current_setting('role')` porque o trigger é `security definer`) são limitadas, não a service role.
  Um advisory lock por prestador impede que duas propostas simultâneas passem juntas.
- `assist_usage_events` (`id` identity, `user_id → profiles on delete cascade`,
  `used_at timestamptz`): uma linha por chamada concedida de qualquer um dos três assistentes (`request-assist`, `quote-assist`, `care-summary`); a cota é a
  contagem das linhas dos últimos 60 minutos. RLS ligada, **sem política e sem grant** para
  `anon`/`authenticated` (exceção declarada ao "toda tabela tem política" em `12_rls_matrix`);
  só `take_assist_quota` grava, e apaga as do próprio usuário com mais de 2 horas; `run_retention_purge` (pg_cron, diário às 03:00) apaga as com mais de 1 dia.
- `assist_usage` (`user_id → profiles on delete cascade`, `window_start timestamptz`,
  `count int`, pk (`user_id`, `window_start`)): contador da cota por hora da versão anterior,
  sem gravação desde `20261118500001`; mesmas regras de RLS e grant.
- Funções:
  - `take_assist_quota(p_user uuid, p_limit int) → boolean` (service role): consome 1
    chamada da janela deslizante de 60 minutos do usuário, de forma atômica; `false` quando
    estourou ou `p_limit < 1`. Ver "Assistente (`request-assist`)".
  - `open_requests_for_me()` → pedidos `open` e não vencidos cuja ocupação o prestador
    tem aprovada (registro não `rejected`) e cujo bairro ele atende, sem expor
    telefone/e-mail do cliente. Colunas: `id, occupation_slug, neighborhood_id,
    neighborhood_name, description, preferred_dates, urgent, expires_at, created_at,
    proposal_count, my_proposal_id, my_proposal_status`.
  - `accept_proposal(p_proposal uuid, p_period tstzrange)` (cliente dono do pedido):
    proposta `accepted`, outras `declined`, pedido `matched`, cria `bookings`
    (`origin 'platform'`, `status 'accepted'`), cria/atualiza `provider_clients`.
    O pedido precisa estar `open` e dentro de `expires_at`; o período é futuro, de no
    máximo 24 horas e a até 2 anos (senão `slot_unavailable`). A disponibilidade do
    prestador não é exigida (o horário vem combinado na proposta), mas o período não pode sobrepor plantão atribuído ou em check-in
    do prestador nem um dia de folga dele (`time_off`): `slot_unavailable`, e a proposta continua aberta para outro horário.
  - `requests.expires_at` começa em 7 dias e o cliente não passa de 30 dias.
- RLS: cliente vê os próprios pedidos e as propostas recebidas; prestador vê as
  próprias propostas e os pedidos por `open_requests_for_me()`.

**Agenda e atendimentos** (`05_bookings.sql`)

- `bookings` (`id`, `client_id → profiles null` (null para cliente próprio sem
  conta), `provider_client_id → provider_clients null`, `provider_id`,
  `occupation_slug`, `service_id null`, `request_id null`, `proposal_id null`,
  `household_id null`, `period tstzrange not null`, `price_cents`,
  `status booking_status`, `origin booking_origin`, `platform_fee_cents int default 0`,
  `notes`, `canceled_reason`).
  - `exclude using gist (provider_id with =, period with &&) where (status in ('requested','accepted','paid','in_progress'))`.
  - `check (client_id is null or provider_id is null or client_id <> provider_id)`:
    ninguém é os dois lados de um atendimento. `updated_at timestamptz` é mantido por trigger.
  - `period` tem começo e fim (`bookings_period_check`), em datas de verdade e não `infinity` (trigger
    `bookings_05_period`, desde a migração `20261231120001`). O trigger confere só o período que está sendo escrito: uma
    linha antiga sem fim ainda pode mudar de situação, não para a exclusão da conta e não impede a volta de uma cópia do
    banco.
  - `notes` de atendimento da plataforma muda enquanto o serviço está vivo (`requested`, `accepted`, `paid` ou
    `in_progress`). Depois disso, ou com um bloqueio entre os dois, `not_allowed` (trigger `bookings_12_notes`). O
    atendimento próprio não tem esse limite, e a exclusão da conta continua apagando o texto.
- `booking_events` (`id`, `booking_id`, `from_status`, `to_status`, `actor_id`, `reason`, `at`).
  `reason` é o motivo livre passado a `transition_booking` (apagado por `anonymize_user`).
- **Trava trabalhista** (trigger em `bookings` e `shifts`): se a ocupação tem
  `labor_lock` (em `shifts`, sempre), conta os dias distintos (fuso São Paulo; um período
  que termina à meia-noite não toca o dia seguinte) na semana ISO com atendimento do
  mesmo prestador para o mesmo cliente (ou `household_id`/`provider_client_id`; entradas
  do CRM com o mesmo telefone ou e-mail são o mesmo empregador). "Ativo" para a trava é
  qualquer status exceto `canceled` (e, em `shifts`, `assigned`/`checked_in`/`completed`):
  concluir um atendimento não libera um terceiro dia. Mais de
  `labor_lock_days_per_week` → `raise exception using errcode = 'P0001', message = 'labor_lock'`.
  O limite é `platform_settings.labor_lock_days_per_week` (padrão 2; `admin_set_setting` aceita 1 a 7;
  a tela de configurações pede parecer jurídico para mudar).
  Vale para `book_direct`, `accept_proposal`, `create_own_booking`, `accept_shift_offer` e
  para a troca de `period`.
- **Comissão:** `compute_platform_fee(p_booking uuid) returns int`:
  0 se `commission_enabled` é false, se `origin = 'own'`, se a política não é
  `comissao_primeiro_servico`, ou se já existe atendimento **de origem `platform`**
  `completed`/`released` entre o mesmo cliente (ou o mesmo `provider_client_id`) e
  prestador **com pagamento `received`/`confirmed`/`released` pelo app**; senão
  `price_cents * commission_bps / 10000` (truncado) e, se `commission_cap_cents > 0`, no máximo
  esse teto. Gravada em `platform_fee_cents`
  quando o atendimento vira `accepted` e não muda depois.
- `transition_booking(p_booking uuid, p_to booking_status, p_reason text default null)`:
  única forma de mudar `status` (update direto de `status` é bloqueado por
  trigger fora dessa função e da service role). Transições:
  - prestador: `requested→accepted`, `requested→canceled`, `accepted→in_progress`,
    `paid→in_progress`, `in_progress→completed`, `accepted→canceled`. Só aceita o pedido que ainda espera resposta:
    até 48 horas depois de feito e antes do horário marcado (as datas de `private.expire_booking_requests`, que passa a
    cada 15 minutos) e com a conta do cliente ativa (senão `invalid_transition`), sem bloqueio entre os dois (senão
    `not_allowed`). Recusar e cancelar continuam valendo em todos esses casos.
  - cliente: `requested→canceled`, `accepted→canceled`, `completed→disputed`
    (até 7 dias após o fim), `completed→released`.
  - service role (webhook): `accepted→paid`, `paid→released` (escrow), `paid→canceled`
    (reembolso, `PAYMENT_REFUNDED`), `*→disputed` (menos `disputed→disputed`).
  - admin: qualquer transição, com motivo obrigatório (motivo vazio ou só espaços →
    `not_allowed`). O admin não muda `status` por UPDATE direto.
  Cada transição grava `booking_events` e `audit_log`. Só age quem ainda faz parte do atendimento, a administração ou o
  servidor.
- `book_direct(p_provider uuid, p_service uuid, p_period tstzrange, p_notes text, p_neighborhood uuid)`
  (cliente): cria `requested` com `origin 'platform'` se o horário é futuro, está dentro
  da disponibilidade, fora de `time_off` e de plantão atribuído ou em check-in do prestador, e a ocupação do serviço está aprovada.
  No máximo 3 `requested` abertos por cliente e prestador (cancelamentos das últimas 24 horas também contam), 10 por cliente e 20 no total por prestador
  (`booking_limit`). Serviço que saiu do catálogo (`occupations.is_active = false`) dá `service_retired`, aqui e em
  `book_instant`; o que já foi pedido continua.
- `instant_options(p_occupation, p_neighborhood, p_day, p_period)` (qualquer pessoa) e
  `book_instant(p_provider, p_service, p_period, p_price_cents, p_neighborhood, p_notes)` (cliente), plano SC-11: até 3 opções com
  preço fechado e até 2 horários livres, e o atendimento já `accepted`. Só com `instant_booking_enabled` e
  `services.instant_booking` ligadas; preço único, duração e unidade que valha pelo serviço todo; 2 horas de
  antecedência; no máximo 3 sem pagar por cliente (`booking_limit`); preço diferente do publicado dá `price_changed`;
  repetir o mesmo pedido devolve o mesmo atendimento.
- `call_now_range(p_occupation, p_neighborhood)` (qualquer pessoa), `call_now(p_request, p_max_price_cents)` (dono do
  pedido), `my_request_offers()`, `accept_request_offer(p_offer, p_arrival_minutes)` e `decline_request_offer(p_offer)`
  (profissional), plano SC-12: ofertas em `request_offers` (só a própria pessoa lê as suas). Trava na ordem pedido,
  perfil do cliente, profissional. `workeasy-request-calls` (a cada minuto) manda a segunda leva e encerra o que venceu;
  `workeasy-request-offers-retention` apaga após 90 dias. Só com `call_now_enabled` e `instant_booking_enabled`.
  A faixa de preço é a mesma com ou sem plantão de cuidado; quem está de plantão fica de fora só na hora da chamada
  (DD29, DD50). Quem foi bloqueado, foi suspenso ou parou de receber pedidos depois da chamada não entra na segunda
  leva e deixa de ver a oferta em `my_request_offers()` (migração `20261231121001`).
- `create_own_booking(p_provider_client uuid, p_occupation text, p_period tstzrange, p_price_cents int, p_notes text)`
  (prestador): cria `accepted` com `origin 'own'` (sem comissão nunca) para uma entrada
  do CRM com `origin = 'own'`. O atendimento próprio **não tem conta do outro lado**
  (`client_id` sempre nulo): ninguém o vê, ele não abre acesso a perfil, não é
  avaliável e não zera comissão de atendimento da plataforma. A trava trabalhista o
  conta pela entrada do CRM. O período tem começo e fim e vai até 60 dias, como o plantão (senão `invalid_input`).
- `available_slots(p_provider uuid, p_day date, p_duration_minutes int)` →
  `tstzrange[]` livres no dia. A ocupação por plantão de cuidado (atribuído ou em check-in) conta só para o próprio
  prestador e para a conta da casa que tem com ele um plantão atual: atribuído ou em check-in, e que ainda não terminou.
  Visitante, outras contas e casa com plantão já feito, cancelado ou passado veem a hora como livre, e a recusa acontece
  na hora de marcar (DD29, DD50; migrações `20261118600014` e `20261231121001`).
- RLS: cliente e prestador veem os atendimentos de que participam; admin vê tudo.
- **Contato (perfil):** `profiles_select_counterpart` usa `private.shares_contact`; a
  linha de `providers` usa `private.is_counterpart`. Ambas só olham dados escritos pelo
  servidor (`bookings.client_id/provider_id` de atendimentos `origin 'platform'`,
  propostas, plantões designados), nunca coluna que o outro lado digitou. O cliente
  recebe o perfil (telefone) do prestador depois que o atendimento passa de `requested`
  (a linha de `providers`, para mostrar o nome, vem desde o pedido ou desde a proposta,
  mas uma proposta **não** compartilha o perfil: só `private.is_counterpart` olha
  propostas, `private.shares_contact` não); o prestador vê o perfil do cliente só depois do aceite, nunca o
  do pedido em que só propôs; quem só recebeu uma oferta de plantão não vê ninguém.
  **Com um bloqueio entre os dois**, `private.shares_contact` só vale para o que está em andamento: atendimento
  `accepted`, `paid`, `in_progress` ou `completed` e plantão designado, em check-in ou concluído, até 7 dias depois do
  fim combinado (o prazo para contestar), e atendimento `disputed` enquanto a contestação não é decidida. O prazo conta
  do horário combinado, mesmo que ninguém tenha marcado o fim. O atendimento que registra o fechamento de um plantão de
  equipe (`private.team_closures`) não conta como em andamento. Sem o nome, as telas do profissional mostram "Cliente".
  Sem bloqueio, o contato não tem prazo. `private.is_counterpart` não olha bloqueios.

**Pagamentos e assinaturas** (`06_payments.sql`)

- `provider_payouts` (pedido de repasse: valor, tarifa, máscara da chave, referência no Asaas, `requested`, `sent`, `paid` ou `failed`): só o dono e a administração leem, só o servidor escreve (`payout_context`, `payout_save_key`, `payout_start`, `payout_record`). A chave completa fica em `private.provider_payout_keys`. `payments.expected_credit_on` guarda o dia previsto de crédito que veio no aviso do Asaas.
- `provider_payment_accounts` (`provider_id pk`, `asaas_account_id`,
  `asaas_wallet_id`, `api_key_secret_id uuid` (Supabase Vault), `status text`).
- `customer_payment_profiles` (`user_id pk`, `asaas_customer_id`).
- `payments` (`id`, `booking_id null`, `quote_id null`, `provider_id`,
  `payer_id null → profiles`, `asaas_payment_id text unique`, `method payment_method`,
  `amount_cents`, `platform_fee_cents`, `status payment_status`, `escrow bool`,
  `invoice_url`, `pix_qr_code text`, `pix_payload text`, `due_date date`,
  `raw jsonb`, `updated_at`). Índices únicos parciais
  `payments (booking_id) where status = 'pending' and booking_id is not null` e
  `payments (quote_id) where status = 'pending' and quote_id is not null`: no máximo uma
  cobrança `pending` por atendimento e por orçamento (cobranças pagas, canceladas etc. não
  contam; `pending` sem atendimento nem orçamento não é limitado).
- `payment_events` (`id`, `asaas_event_id text unique`, `payment_id null`,
  `event_type`, `payload jsonb`, `processed_at`). Idempotência do webhook.
- `subscriptions` (`provider_id pk`, `plan plan_code`, `status subscription_status`,
  `asaas_subscription_id`, `current_period_end`, `canceled_at`). `status = 'pending'`:
  assinatura criada no Asaas e ainda não paga (sem período); `past_due` fica só para
  pagamento atrasado. Não há `check` nem política que enumere estados: a leitura é por
  `provider_id`/admin, e nenhuma função do banco filtra por `status`.
- Escrita só pela service role (Edge Functions); leitura pelo dono (pagador ou
  prestador) e admin. Nada de dado de cartão no banco. `payments.raw` (payload do
  gateway, com nome, CPF/CNPJ e e-mail do pagador) **não é legível pela API**: o grant de
  `select` em `payments` é por coluna, sem `raw`, então o app lista as colunas (`select *`
  é negado). O admin lê o payload por `admin_get_payment_raw(p_payment)`, que grava
  `audit_log`.
- RPCs da service role: `store_provider_payment_secret(p_provider, p_secret) returns uuid`
  e `get_provider_payment_secret(p_provider) returns text` (chave da subconta no Vault).

**Orçamentos e avaliações** (`07_quotes_reviews.sql`)

- `quotes` (`id`, `provider_id`, `provider_client_id null`, `client_name`,
  `client_phone`, `title`, `items jsonb` (`[{description, quantity, unit_price_cents}]`),
  `total_cents` (calculado por trigger), `valid_until date`, `notes`,
  `status quote_status default 'draft'`, `public_token uuid unique default gen_random_uuid()`).
- `get_quote_by_token(p_token uuid)` (anon): orçamento + nome público do prestador;
  sem dados de outros clientes. Traz `version`, que muda com o título, os itens, a validade ou as observações.
  `respond_quote(p_token uuid, p_accept bool, p_expected_total_cents int, p_version text)`
  (anon) muda para `accepted`/`declined` se `sent` e dentro da validade (a data de
  validade é a de São Paulo; vale até o último dia). O aceite leva o total e a versão que o cliente leu; se um dos dois
  mudou, `quote_total_changed`, e a página mostra o orçamento de novo. Página aberta antes da migração `20261231121001`
  manda só o total, e ele continua valendo. A auditoria guarda o total e a versão respondidos.
  Cada item é `description`, `quantity` (até 3 casas decimais) e `unit_price_cents`, e nada mais. Itens inválidos (não é
  lista, sem `description`, `quantity` ≤ 0, preço não inteiro, outra chave) → `quote_items_invalid`; um orçamento salvo
  antes dessa regra continua andando enquanto os itens dele não mudam. A data de criação é a do servidor, e o limite de
  30 orçamentos por dia conta por ela.
  `provider_client_id` só aponta para entrada do CRM do mesmo prestador (FK composta).
- `reviews` (`id`, `booking_id unique`, `client_id`, `provider_id`,
  `rating smallint 1-5`, `comment text <= 1000`, `published bool default true`).
  Insert só se o atendimento é do cliente, é de origem `platform`, está
  `completed`/`released` e tem pagamento `received`/`confirmed`/`released` pelo app; ou, pago
  direto, está `released` por confirmação do próprio cliente e sem pagamento `held`/`refunded` (DD245). Se a
  ocupação tem `rating_ranking = false`, `published` é forçado a false (fica só para o
  prestador e o admin). Pela API, o insert aceita só `booking_id`, `client_id`, `provider_id`, `rating`,
  `comment` e `published`, e o update só `rating`, `comment` e `published` (permissão por coluna, migração
  `20261231124001`): o id, a data, o atendimento e as duas pessoas ficam como foram gravados. `rating` e
  `comment` são de quem escreveu, e nem o admin os muda; `published` é só do admin (uma avaliação ocultada
  pela moderação continua oculta). Conta encerrada não cria nem reescreve avaliação: `check_review` trava o
  perfil do autor (`for share`), e a avaliação e o encerramento da conta esperam um pelo outro. Ocultar ou
  mostrar de novo grava `review.hidden` ou `review.shown` em `audit_log`; quando a avaliação sai da página
  porque a ocupação deixou de ter nota, a ação é `review.hidden_by_rule`.

**Aviso no aparelho** (FD-10, DD193; chave `device_push_enabled`)

- `private.user_devices` (`transport` web, android ou ios, endereço, chaves, datas): até 5 por conta; a API não lê.
  `register_device` liga e desliga; `notification_devices` e `forget_device` são só do `notify-dispatch`.
- `private.notify` põe `push` antes dos outros canais para quem tem aparelho ativo, mesmo com `notify_failover_enabled`
  desligada. `_shared/web-push.ts` cifra e assina (RFC 8291 e 8292) sem biblioteca; `_shared/push.ts` escolhe o serviço.
- Chaves: segredo `WEB_PUSH_VAPID_PRIVATE` e configuração pública `web_push_public_key`, criados por
  `scripts/supabase_web_push.py`. Trocar o par faz cada navegador se registrar de novo ao abrir o site.
- No navegador: `public/push-sw.js`, `platform/notifications.ts` e `components/avisos/`.

**Notificações** (`08_notifications.sql`)

- `notifications` (`id`, `user_id null`, `phone`, `email`, `channel`,
  `template text`, `params jsonb`, `status notification_status default 'queued'`,
  `scheduled_for timestamptz default now()`, `sent_at`, `attempts int`, `error`,
  `claimed_at timestamptz null` — horário da última reivindicação).
- Triggers enfileiram: proposta recebida (cliente), atendimento aceito (os dois),
  lembrete 24 h antes (os dois), pagamento recebido (prestador, uma vez por pagamento,
  também em `received → confirmed`), pedido de agendamento direto (prestador, `agendamento_solicitado`), pedido novo do marketplace (trigger `requests_60_notify_providers`: até 30 prestadores que podem responder o pedido, escolhidos por proximidade e sorteio e avisados na ordem do `id`, para dois pedidos do mesmo momento não travarem um ao outro, nunca o cliente nem quem tem bloqueio com ele; modelo `pedido_novo`), orçamento respondido (prestador), plantão oferecido
  (cuidador). **Só contato confirmado pelo Auth recebe mensagem:** WhatsApp para
  `auth.users.phone` com `phone_confirmed_at`, e-mail para `auth.users.email` com
  `email_confirmed_at`. O `profiles.phone` digitado pelo usuário nunca é destino; sem
  contato confirmado nada é enfileirado. Há um teto de envios por destinatário e dia de São Paulo (`notification_daily_cap`, padrão 50; 0 desliga os envios). Não há cadastro por senha: a conta nasce no
  primeiro login por código (`shouldCreateUser: true`, `services/auth.ts`), então o cadastro
  (`[auth] enable_signup`) fica ligado e a confirmação de e-mail e de telefone também. A partir da
  primeira confirmação de um telefone, o código enviado ao número é a única chave da conta (trigger
  `drop_password_on_phone_confirmation` em `auth.users`); para e-mail, o próprio Auth já garante isso.
- `claim_notifications(p_limit int)` (service role): marca `sending`, grava
  `claimed_at = now()`, soma 1 em `attempts` e devolve um lote vencido, com
  `for update skip locked`. Também retoma linhas em `sending` com `claimed_at` de mais de
  10 minutos (ou nulo): a função de envio foi encerrada à força. A retomada renova
  `claimed_at` e **não soma tentativa** (a reivindicação perdida já contou). Uma linha
  `sending` reivindicada há menos de 10 minutos não é tocada. `dispatch_notifications`
  também dispara o despachante quando só há linhas paradas.
- Agendador (`pg_cron`): `workeasy-dispatch-notifications` (chama a função `notify-dispatch`
  se o Vault tem `notify_dispatch_url` e `cron_secret`) e `workeasy-expire-stale` (a cada
  15 min fecha pedidos vencidos, expira orçamentos `sent` vencidos e ofertas de plantão
  que já começaram, e apaga contadores `assist_usage` com mais de 1 dia). A lista completa dos
  agendamentos está em "Agendamentos (pg_cron)", mais abaixo.
- Templates (nomes que precisam existir no WhatsApp Business):
  `proposta_recebida`, `atendimento_confirmado`, `lembrete_atendimento`,
  `pagamento_recebido`, `orcamento_respondido`, `plantao_oferecido`, `agendamento_solicitado`, `pedido_novo` (duas variáveis: ocupação e bairro; no máximo 10 por prestador em 24 horas, teto próprio, para não consumir o teto diário compartilhado das mensagens transacionais), `shift_canceled_by_deletion` e `booking_canceled_by_deletion` (estes dois vêm da exclusão de conta). São 10 modelos.

**Agendamentos (pg_cron)**

As migrações criam estes agendamentos, entre outros:

| Nome | Quando | O que faz |
|---|---|---|
| `workeasy-dispatch-notifications` | a cada minuto | chama `notify-dispatch` (precisa de `notify_dispatch_url` e `cron_secret` no Vault) |
| `workeasy-expire-stale` | a cada 15 min | fecha pedidos, orçamentos e ofertas vencidos |
| `workeasy-booking-reminders` | a cada 15 min | enfileira os lembretes de atendimento |
| `workeasy-expire-booking-requests` | a cada 15 min | expira pedidos de agendamento sem resposta |
| `workeasy-expire-pro-plans` | minuto 17 de cada hora | rebaixa o Pro cujo período (mais `pro_grace_days`) acabou |
| `product-events-retention` | 03:17 | apaga eventos de produto antigos |
| `user-devices-retention` | 03:33 | apaga aparelhos sem uso há 60 dias (FD-10) |
| `notification-counts-retention` | 03:23 | apaga contadores do teto diário de notificações |
| `retention-purge-daily` | 03:00 | `run_retention_purge()` |

O agendamento `workeasy-background-check-purge` (migração `20270101100002`, DD259) roda às 03:20 UTC (`20 3 * * *`, 00:20 em Brasília). O contrato do módulo Pro (incluindo `workeasy-booking-reminders` e demais pontos de manutenção) está em `docs/arquitetura/pro-lacunas.md` (§7).

Os horários são os do banco (UTC no Supabase). A remoção de antecedentes retirados usa o endereço e a
credencial dos avisos, já guardados no Vault (`docs/operacao/11-agendamento-de-rotinas.md`).

**Rodada de 24/11/2026** (`20261124100001` a `20261124100010`; a 07 valida as duas chaves do piloto, a 08 faz a exclusão de conta apagar também a cidade do perfil, o texto livre das propostas e a lista de espera, a 09 reúne as correções da revisão adversarial e a 10 troca os títulos livres de orçamentos e serviços na exclusão do prestador)

- Chaves novas de `platform_settings`, públicas: `care_line_open` (false: a linha Cuidado só
  aparece no menu de administradores e de contas que já estão nela) e `pilot_neighborhoods`
  (`[]`: lista de slugs dos bairros que o formulário de pedido oferece; vazia = todos).
  Desde a migração `20261124100007`, `admin_set_setting` confere as duas: `care_line_open` só
  aceita verdadeiro ou falso e `pilot_neighborhoods` só aceita lista de slugs de bairros que existem.
- `care_access()` (authenticated): verdadeiro para quem tem casa, oferta de plantão ou plantão.
- `waitlist_entries` (`id`, `user_id`, `neighborhood_id`, `occupation_slug null`,
  `occupation_key` gerada, `created_at`; única por conta, bairro e serviço). RLS: a conta lê,
  insere e apaga as suas; admin lê. Trigger: no máximo 20 por conta (`waitlist_limit`).
  `admin_waitlist_summary()` (admin): pessoas por bairro e serviço.
- `shifts_insert_admin`: admin insere plantão em qualquer casa; o trigger
  `shifts_60_audit_admin_insert` grava `shift.created_by_admin`.
- `user_blocks` (`blocker_id`, `blocked_id`, `origin` `provider` ou `request`, `created_at`, `ref`).
  A tabela não é lida nem escrita pelo app (sem grant para `anon` e `authenticated`, RLS sem política):
  só por função: `block_provider(uuid)`, `block_request_author(uuid)`, `unblock_user(uuid)` e
  `my_blocks()`, que devolve `ref`: o id do prestador, que já é público, ou, para um cliente
  bloqueado a partir de um pedido, a referência sorteada e guardada com o bloqueio (coluna `ref`,
  migração `20261231124001`). O id do cliente nunca sai, e a referência não diz nada sobre ele.
  `unblock_user` recebe esse `ref`; uma página aberta desde antes dessa migração recebe `not_found` e
  funciona depois de recarregada. Limite de 200 por conta (`block_limit`). O bloqueio vale nos dois sentidos em
  `search_providers`, `open_requests_for_me`, no aviso de pedido novo e nos triggers
  `proposals_15_blocked` e `bookings_15_blocked` (reserva de origem `platform`), que recusam com
  `not_allowed`. Vale também no aceite de um pedido de horário feito antes dele (`transition_booking`), na observação do
  atendimento (`bookings_12_notes`), no endereço (`set_booking_address`: o que falta ainda pode ir uma vez, para o serviço
  combinado acontecer, e o que já foi não muda mais) e, 7 dias depois do fim combinado, no contato e no endereço
  (`private.shares_contact`, `booking_address`; migração `20261231120001`). Conta encerrada não lê o contato de ninguém.
  Na linha de cuidado vale entre a família e o cuidador (migração `20261231122001`): `offer_shift` e
  `accept_shift_offer` recusam com `not_allowed`, a oferta aberta sai de `caregiver_shifts()` e o plantão devolvido não
  volta para quem tem bloqueio com a família; no plantão já designado, o primeiro nome da pessoa cuidada deixa de
  aparecer. Nas corridas, impede formar par na oferta, no aceite, na atribuição, na van
  e na viagem compartilhada (`private.ride_safety_can_pair`, `private.ride_pair_allowed` e
  `private.guard_ride_pool_pairing`; migrações `20261231130001` e `20261231131001`); o bloqueio feito em uma corrida
  (`private.ride_pair_blocks`) vale só nas corridas. Não desfaz o que já existe (DD63): o atendimento aceito, o plantão
  designado (com entrada, saída e relatório) e a viagem aceita seguem até o fim, e o gestor ainda fecha o plantão de
  equipe já trabalhado (`bookings_15_blocked` deixa passar a reserva que o fechamento anota em `private.team_closures`).
- `search_providers`: depois do lugar e da profissão principal (DD252), com ranking, quem tem 3 ou mais avaliações vem primeiro pela média; os
  demais giram por dia (`md5(id || dia de São Paulo)`), não mais por nome.
- `content_reports` (`id`, `reporter_id null`, `target_type` `provider`, `review` ou `request`,
  `target_id`, `target_user_id null`, `reason`, `details`, `status` `open`, `actioned` ou
  `dismissed`, `resolution_note`, `resolved_by`, `resolved_at`, `created_at`). Quem denunciou lê as
  suas, sem `target_user_id`, `resolution_note` nem `resolved_by`: a permissão é por coluna (migração
  `20261231123001`) e vale para todo usuário do app. Admin lê todas, e essas três colunas só por
  `admin_list_reports`; escrita só por função: `report_content(tipo, alvo, motivo, detalhes)`,
  `report_review(prestador, criado_em, motivo, detalhes)` (a página pública não envia o id da
  avaliação), `admin_list_reports(status, limite, deslocamento)` e
  `admin_resolve_report(denúncia, status, anotação)`, que grava `report.resolved`. Dez denúncias por
  conta em 24 horas (`report_limit`); uma aberta por alvo e denunciante.
- O trigger `profiles_70_clear_reports_and_blocks` apaga, na exclusão da conta, os bloqueios dela
  e o texto e a autoria das denúncias que ela fez.
- Colunas novas: `payments.received_at` (primeira vez que o pagamento ficou pago; trigger),
  `providers.approved_at` (primeira aprovação; trigger), `quotes.completed_at`
  (`mark_quote_completed(orçamento, feito)`, só o dono do orçamento e só em `accepted`) e
  `proposals.available_from` (data, opcional). Nenhuma é gravável direto pelo cliente, exceto
  `available_from` na criação da proposta.
- `subscription_status_history` (`id`, `provider_id`, `from_status null`, `to_status`,
  `changed_at`): uma linha por estado da assinatura, gravada por trigger; o prestador lê as suas
  e admin lê todas.
- `consent_purpose` ganha `ai_assist` (aceite antes de usar um assistente de IA).

**Linha de cuidado** (`09_care.sql`)

- `households` (`id`, `owner_id → profiles`, `name`, `neighborhood_id`, `notes`).
- `care_recipients` (`id`, `household_id`, `first_name`, `birth_year`,
  `preferences text`, `emergency_contact text`, `adult_declared_at`, unique (`id`, `household_id`)). Sem
  diagnóstico, sem medicação: dados de saúde não entram. Só pessoa com 18 anos completos (DD19, DD45):
  o cadastro exige a declaração, que leva a hora do servidor e depois não se apaga nem muda, e recusa
  ano de nascimento que só pode ser de menor. Os dois casos respondem `adult_declaration_required`
  (trigger `care_recipients_05_adult_declaration`, no cadastro e na alteração, migração
  `20261231122001`). Quem foi cadastrado antes da declaração continua editável sem ela.
- `shifts` (`id`, `household_id`, `care_recipient_id`, `provider_id null`,
  `period tstzrange`, `rate_cents`, `caregiver_payout_cents`, `status shift_status`,
  `notes`). Exclusão de sobreposição por prestador; trava trabalhista sempre ativa. O período tem data de
  começo e de fim, com no máximo 60 dias (`shift_too_long`); um plantão antigo sem data não é designado a
  ninguém (trigger `shifts_06_period_taken`). As observações (`notes`) são as instruções
  daquele plantão: não mudam depois que ele acaba ou é cancelado, nem enquanto houver bloqueio entre a
  família e o cuidador designado (trigger `shifts_12_notes`, `not_allowed`, migração `20261231122001`).
  FK composta (`care_recipient_id`, `household_id`) → `care_recipients`: o plantão só
  nomeia assistido da própria casa.
- `shift_offers` (`shift_id`, `provider_id`, `status text check in ('offered','accepted','declined','expired')`, pk composta).
- `checkins` (`id`, `shift_id`, `provider_id`, `kind text check in ('in','out')`,
  `at`, `lat numeric`, `lng numeric`, gravados com 3 casas decimais e só com consentimento `location`).
- `daily_reports` (`id`, `shift_id unique`, `provider_id`, `meals text`,
  `activities text`, `mood text`, `notes text`). Relatório não clínico.
- **Ocupação de cuidado:** a política tem a unidade de preço `plantao`
  (`private.is_care_occupation`). Prestador de cuidado = `approved`, com ocupação de
  cuidado aprovada e registro não `rejected`.
- Funções: `offer_shift(p_shift, p_providers uuid[])` (admin ou dono) oferece **só a
  prestadores de cuidado**, nunca ao dono da casa, com no máximo 10 ofertas por plantão e
  30 ofertas por família em qualquer janela de 24 horas (`offer_limit`; contam também as reenviadas a quem tinha oferta expirada; o admin não tem esse limite);
  `accept_shift_offer(p_shift)` (cuidador; primeiro que aceita leva, demais
  `expired`; exige cadastro e ocupação de cuidado aprovados e nenhum bloqueio com a família; passa pela
  trava trabalhista e pela exclusão de sobreposição),
  `check_in(p_shift, p_kind, p_lat, p_lng)` (cuidador designado, dentro de ±2 h do
  início/fim, senão `checkin_window`; check-out antes do check-in → `invalid_transition`; coordenadas
  só com consentimento `location` vigente no histórico de `consents` (migração `20261109400004`),
  senão o registro entra sem `lat` e `lng`, sem erro),
  `submit_daily_report(...)` (um relatório por plantão; reenviar substitui),
  `cancel_shift(p_shift, p_reason)` (cuidador: volta a `open` e reoferece, a oferta dele
  vira `declined` e as dos convidados que ainda podem aceitar (cadastro e ocupação de cuidado aprovados,
  sem bloqueio com a família) voltam a `offered` com nova notificação; família: `canceled`),
  `caregiver_shifts()` (o cuidador lê assim: `shift_id, period, status, offer_status,
  caregiver_payout_cents, notes, neighborhood_name, recipient_first_name`, este vazio enquanto houver bloqueio com a família, sem valor
  cobrado da família, sem contato e sem preferências). A oferta aberta expira quando o cadastro do
  cuidador perde a aprovação (`private.on_provider_unapproved`) ou quando ele fica sem nenhuma ocupação
  de cuidado aprovada, por decisão da equipe ou porque tirou o serviço do cadastro
  (`private.expire_care_offers`, migração `20261231122001`); o plantão já designado continua.
- RLS: a família lê só o que é dela e o admin tudo. O cuidador **não** lê a tabela
  `shifts` (nem oferecido nem designado: ela traz `rate_cents` e ids da casa e do
  assistido); lê `caregiver_shifts()`, as próprias ofertas, check-ins e relatórios. A
  família só lê o perfil do cuidador depois que ele aceitou (designado), e o cuidador só
  lê o da família depois de designado; uma oferta não compartilha nada.

**LGPD e auditoria** (`10_privacy_audit.sql`)

- `consents` (`id`, `user_id`, `purpose consent_purpose`, `version text`,
  `granted bool`, `at`). Só insert pelo próprio usuário (histórico, nunca update). O grant
  de insert é por coluna (`purpose`, `version`, `granted`): `user_id`, `at` e `created_at`
  vêm do servidor, então o histórico não é forjável nem retroativo.
- `data_requests` (`id`, `user_id`, `kind data_request_kind`, `status text`,
  `completed_at`, `result_path`). O usuário só informa `kind` (insert por coluna);
  `status` (começa `pending`), `completed_at` e `result_path` são da service role.
- `audit_log` (`id bigserial`, `actor_id`, `action text`, `entity text`,
  `entity_id text`, `data jsonb`, `at`). Só insert, via `log_event(...)` security
  definer e triggers; `update`/`delete` revogados de todos, inclusive authenticated;
  leitura só admin. `log_event` com a service role grava qualquer ação. O papel `authenticated` não tem execução de `log_event` desde a migração `20261109100003`, então nenhum usuário do app grava no log por essa função. A regra da chamada sem service role (ações `client.<nome>`, `data` de até 4 KB, 60 entradas por minuto) continua no corpo da função, mas nenhum papel do app consegue chegar até ela. O texto livre que entrou em `audit_log` (motivos de
  admin) não é apagado: o log é imutável.
- `anonymize_user(p_user uuid)` (service role): apaga dados pessoais de
  `profiles`, `providers`, `provider_clients`, casas e assistidos do usuário, apaga os
  registros de `provider_documents` e, por gatilho, os números de registro recusados (`private.registry_refusals`), mantém pagamentos e atendimentos anonimizados
  (obrigação fiscal; `notes`, `canceled_reason` e `booking_events.reason` são apagados,
  e `payments.raw` fica só com os campos fiscais, sem dados do pagador; zera o texto livre dos plantões e dos relatórios diários da família e troca o nome da casa e do assistido por um rótulo genérico; copia todas as decisões de `consents` para `consent_proofs`, sem o id da conta, com `retain_until` = exclusão + 5 anos, ligadas por `consent_proof_links` (prazo pendente de parecer jurídico), grava
  `audit_log`. **Ordem obrigatória da exclusão de conta:** (1) `account-delete` remove a
  pasta `provider-documents/<user_id>/` pela Storage API (o SQL não apaga objetos);
  (2) `anonymize_user`, que falha com `storage_not_empty` enquanto houver arquivo na
  pasta; (3) apaga o usuário do Auth.
- **O que a exclusão do usuário do Auth mantém** (FKs `on delete set null`, anonimizados):
  atendimentos, eventos, pagamentos, avaliações, entradas do CRM, `data_requests`. **O que
  apaga junto** (`on delete cascade`): casas, assistidos, plantões, check-ins e relatórios
  da família (nenhum pagamento da plataforma está ligado a um plantão, então não são
  registro fiscal), orçamentos e estado de assinatura do prestador (as cobranças ficam em
  `payments`), documentos, notificações e consentimentos. O teste `10_privacy_audit` fixa
  essa tabela de regras. **Apagar uma casa** com plantão é recusado (`household_has_shifts`, trigger `households_10_keep_history`) enquanto a conta do titular existir, porque plantões, check-ins e relatórios são o histórico do cuidado. A tela não mostra o botão nesse caso. Só a exclusão da conta do titular apaga a casa junto (cascade), e antes disso `account-delete` cancela os plantões que ainda não terminaram, com aviso ao cuidador.

**Administração** (`11_admin.sql`)

- `admin_review_document(p_document uuid, p_accept bool, p_reason text)`,
  `admin_set_registry_status(p_provider, p_occupation, p_status, p_reason)`,
  `admin_set_provider_status(p_provider, p_status, p_reason)`,
  `admin_set_setting(p_key, p_value jsonb)` (as chaves editadas pela tela têm tipo e faixa checados
  no banco, erro `23514`/`invalid_setting`: `commission_enabled`, `escrow_enabled` e `receiving_accounts_enabled`
  booleanos; ligar `escrow_enabled` é recusado com `setting_not_authorized` (DD257);
  `commission_bps` 0 a 5000, `pro_price_cents` 100 a 100000, `proposal_limit` 1 a 10,
  `labor_lock_days_per_week` 1 a 7, `commission_cap_cents` 0 a 1000000, `free_proposals_per_month` 0 a 100,
  `pro_trial_days` 0 a 90, todos inteiros; outras chaves passam),
  `admin_resolve_dispute(p_booking, p_to, p_reason)`,
  `admin_set_occupation_approval(p_provider, p_occupation, p_approved bool, p_reason)` (aprovar
  exige política da ocupação, documento `accepted` em cada passo dela e registro não `rejected`;
  sem política, `not_allowed` com `policy missing`),
  `admin_get_payment_raw(p_payment)`,
  `admin_review_payment(p_payment, p_reason)` (marca como tratado um pagamento que exigia ação
  manual: grava `payment.reviewed` com o motivo, obrigatório; recusa `not_allowed` sem motivo ou
  com pagamento inexistente e `invalid_transition` quando nada está aguardando).
  Todas exigem `is_admin()` e gravam `audit_log`. `admin_review_document(false)` exige o motivo e
  retira a aprovação que dependia do documento (ver `provider_occupations`). Também exigem o motivo no banco
  (`not_allowed`, `detail 'reason required'`, migração `20261231123001`): `admin_set_provider_status` para toda
  situação que não seja `approved`, `admin_set_occupation_approval(…, false, …)` e `admin_set_registry_status` para
  toda situação que não seja `confirmed`. `registry.status` grava também a UF e os 3 últimos dígitos do número
  decidido, nunca o número inteiro: `audit_log` não é apagado.
- Visões para o painel (security invoker + RLS de admin, e filtro `is_admin()` na própria
  visão porque participantes leem parte das linhas de origem):
  `admin_provider_queue` (prestadores `pending_review` e `approved` com ocupação ainda a
  aprovar; coluna `occupations_to_approve`) e `admin_provider_queue_v2` (as mesmas linhas, com data
  prevista, situação e etapas que faltam; é a que o app lê), `admin_open_disputes`, `admin_metrics`
  (pedidos, propostas, atendimentos por status, pagamentos por status, prestadores
  por status, na semana e no mês), `admin_payments_attention` (entradas do `audit_log`
  `payment.refund_failed` e `payment.received_after_cancel`, com os dados do pagamento, que ainda
  não foram tratadas; "tratada" = existe depois dela um `payment.refunded_after_cancel` ou um
  `payment.reviewed` do mesmo pagamento, ambos com `entity 'payments'`).

**Receita e service role** (`12_monetization.sql`, `13_service_role_trigger_helpers.sql`)

- `12`: chaves `commission_cap_cents`, `free_proposals_per_month` e `pro_trial_days`; `platform_fee`
  com teto; `check_proposal` com a cota mensal do plano grátis (detalhes nas seções de propostas,
  comissão e assinatura). Decisões e portões em `docs/DECISOES.md`.
- `13`: `private.is_client_context()` e três funções de apoio dos triggers `security invoker` passam a
  ter `execute` para `service_role`. Sem isso, qualquer escrita direta da service role em
  `providers`, `bookings`, `quotes` etc. falhava com "permission denied for function"
  (`setProviderPlan` das Edge Functions ligava e desligava o Pro por esse caminho). O teste
  `14_service_role_triggers` varre os triggers e falha se um deles chamar função que a service role
  não executa.

### Erros do banco

Funções e triggers sinalizam regras com `raise exception` e mensagens-código:
`labor_lock`, `proposal_limit`, `request_not_open`, `not_allowed`,
`invalid_transition`, `slot_unavailable`, `registry_required`,
`documents_missing`, `terms_required`, `review_not_allowed`, `quote_expired`, `unit_not_allowed`,
`quote_items_invalid` (itens do orçamento), `quote_total_changed` (o orçamento mudou depois que a página foi aberta), `quote_daily_limit` (30 orçamentos criados no dia),
`slug_taken` (endereço da página já usado),
`checkin_window` (check-in/out fora de ±2 h), `booking_limit` (pedidos de agendamento
abertos demais, inclusive o ciclo de cancelar e pedir de novo ao mesmo profissional),
`request_limit` (5 pedidos abertos do cliente), `request_daily_limit` (20 pedidos por cliente por dia de São Paulo, cancelados contam, provisório), `consent_daily_limit` (20 concessões de consentimento por finalidade e dia, provisório), `offer_limit` (ofertas de plantão demais),
`offer_declined` (cuidador que recusou o plantão), `shift_too_long` (plantão acima de 60 dias ou sem data de começo ou de fim),
`adult_declaration_required` (pessoa cuidada sem a declaração de 18 anos completos ou com ano de nascimento de menor),
`household_has_shifts` (casa com plantão não pode ser apagada), `client_has_history` (cliente do CRM com
atendimento ou orçamento), `cpf_cnpj_invalid` (dígito verificador), `data_request_limit` (3 solicitações
pendentes do mesmo tipo), `availability_limit` (50 janelas) e `availability_overlap` (janelas que se
sobrepõem no mesmo dia da semana), `free_proposal_limit` (acabaram as propostas
grátis do mês), `report_limit` (10 denúncias em 24 horas), `block_limit` (200 bloqueios por conta), `waitlist_limit` (20 entradas na lista de espera por conta), `storage_not_empty` (a conta
ainda tem arquivos no Storage; só a service role vê). Todos com `errcode P0001`.
O limite de documentos do prestador (60 arquivos na pasta do prestador no bucket `provider-documents`, contados pela função) responde 409 `document_limit` com a frase da própria função `provider-document-upload`, e `services/providers.ts` mostra essa frase; `lib/errors.ts` não traduz esse código.
`lib/errors.ts` traduz cada código para uma frase em pt-BR: os do banco acima e os códigos de conflito das Edge Functions (`already_paid`,
`booking_not_canceled`, `booking_not_chargeable`, `booking_not_payable`, `quote_not_accepted`,
`platform_booking`, `own_booking`, `price_missing`, `payment_in_progress`,
`provider_payment_account_missing`, `payment_key_missing`, `already_onboarded`,
`onboarding_in_progress`, `already_subscribed`, `no_subscription`). `services/proErrors.ts` só
troca a frase quando o texto do prestador difere do geral (hoje, `provider_payment_account_missing`).

## Edge Functions

Cada função tem `supabase/functions/<nome>/handler.ts` (a lógica, com dependências
injetadas) e um `index.ts` fino que monta as dependências reais; regras puras em
`supabase/functions/_shared/*.ts` (sem `Deno.*`, sem imports `npm:`). Os testes de
`test/functions/*.test.ts` rodam no Vitest e, sem alteração, no Deno (`npm run test:deno`);
`npm run test:e2e-functions` exercita as funções no edge-runtime local com serviços externos
falsos (os dois rodam no CI). Toda função valida o JWT do usuário (exceto `asaas-webhook`,
`notify-dispatch` e `background-check-purge`, com `verify_jwt = false` no `config.toml`,
que conferem o próprio segredo), responde JSON `{ ok, data | error }` e grava `audit_log`
nas ações de dinheiro. São 15 funções:

| Função | Quem chama | O que faz |
|---|---|---|
| `asaas-onboard` | prestador | cria subconta Asaas (`POST /accounts`) com os dados fiscais enviados; guarda `walletId`; a chave da subconta vai para o Vault (`store_provider_payment_secret`); registra na subconta um webhook com token próprio (ver "Webhook"); ao retomar uma reserva parada, procura a conta por CPF/CNPJ antes de criar; nunca liga uma conta que é ou foi de outro prestador; com `receiving_accounts_enabled` desligada não abre conta nova: 503 `receiving_accounts_not_configured` (DD258; ver "Conta de recebimento") |
| `payments-create` | cliente | cobra um atendimento `accepted`: garante o cliente no Asaas (`POST /customers`), cria a cobrança (`POST /payments`) com `split` para a carteira do prestador (percentual do valor líquido que corresponde a valor − taxa), só depois de ler no Asaas que a conta dele foi aprovada; com `escrow_enabled`, sem `split` e com `payments.escrow = true` (DD240); Pix devolve QR (`GET /payments/{id}/pixQrCode`) |
| `charges-create` | prestador Pro | cobrança de atendimento próprio ou de orçamento aceito, na subconta do prestador, aprovada pelo Asaas, sem taxa; o pagador é um cliente do CRM (`provider_client_id`, com CPF/CNPJ no cadastro), nunca um `customer` enviado pelo app (400) |
| `payments-void` | cliente ou prestador do atendimento | depois que o atendimento está `canceled`, remove no Asaas (`DELETE /payments/{id}`) as cobranças `pending` dele, na conta certa (raiz para `platform`, subconta para `own`), e marca `payments.status = 'canceled'` (a escrita só atinge pagamento ainda `pending`: um pagamento que o webhook confirmou ou recebeu entre a leitura e a escrita não é sobrescrito); idempotente; chamada por `services/bookings.ts` e `services/proAgenda.ts` depois de um cancelamento bem-sucedido |
| `provider-payout` | prestador aprovado, com conta ativa | saldo da subconta, chave Pix e pedido de repasse (QT-12, DD226): `summary`, `save_key` e `request`. Abre o pedido em `provider_payouts` antes de chamar `POST /transfers`, com `externalReference` `payout:<id>`; estado incerto é procurado em `GET /transfers`, nunca repetido. Só com `provider_payout_enabled` |
| `held-payouts` | agendador (`x-cron-secret`) | envia por Pix, da conta da plataforma, a parte de quem trabalhou nos pagamentos retidos que o cliente confirmou (DD240): acompanha os envios abertos, confere a cobrança no Asaas, abre `provider_payouts` com `payment_id` e envia uma vez só. Chamada por `workeasy-held-payouts` com o endereço e o segredo de `notify-dispatch`; nada novo a configurar |
| `asaas-webhook` | Asaas | valida `asaas-access-token`, grava `payment_events` (idempotente por id do evento), confere a cobrança no Asaas, atualiza `payments` e chama `transition_booking` (`PAYMENT_RECEIVED`/`PAYMENT_CONFIRMED` → `paid`; `PAYMENT_REFUNDED` → `payments.refunded` e atendimento `paid` → `canceled`); pagamento recebido de atendimento já `canceled` não reativa o atendimento e é reembolsado (ver "Webhook") |
| `asaas-withdrawal-auth` | Asaas | responde se um saque pode sair (DD232). Valida `asaas-access-token` com `ASAAS_WITHDRAWAL_TOKEN` e só aprova a transferência gravada em `provider_payouts`, em aberto e com o mesmo valor; recusa o resto |
| `subscriptions-manage` | prestador | assina ou cancela o Pro (`POST /subscriptions`, ciclo mensal) e atualiza `subscriptions`/`providers.plan` |
| `notify-dispatch` | agendador (`CRON_SECRET`) | consome `claim_notifications` e envia ao aparelho (Web Push, APNs ou FCM), por WhatsApp Cloud API (template) ou Resend; sem credencial → `skipped` |
| `account-export` | usuário | devolve JSON com os dados do próprio usuário, lidos com a sessão dele: todas as linhas de cada lista, em páginas de 1.000 (`_shared/lgpd-export-reader.ts`), e em `unavailable` o que não pôde ser lido |
| `account-delete` | usuário | recusa (409 `active_bookings`) se há atendimento `paid`, `in_progress` ou `disputed`; cancela com aviso à outra parte os atendimentos `accepted` ainda não pagos (`cancel_unpaid_accepted_bookings_for_user`) e os plantões futuros ligados à conta, com aviso às partes (`cancel_shifts_for_user_deletion`; plantão em check-in que ainda não terminou também é cancelado, regra provisória pendente de parecer jurídico; plantão já encerrado fica como histórico), sem bloquear a exclusão; se a conta gerencia equipes de plantão, as equipes saem com ela e quem ainda tinha plantão pela frente ou em andamento recebe `shift_canceled_by_deletion` (`private.erase_shift_membership`, migração `20261231122001`); os pedidos ainda abertos da pessoa são cancelados (`private.cancel_open_requests`, migração `20261231121001`); cancela a assinatura Pro e as cobranças `pending` no Asaas, e abre registro de suporte quando a subconta não tem chave (`open_support_task`); registra `data_requests`, chama `anonymize_user` e apaga o usuário do Auth |
| `provider-document-upload` | prestador | recebe um documento de verificação (`step`, `file`, multipart), confere o tipo pelos bytes, recusa HEIC (415), remove o metadado no servidor e grava no bucket `provider-documents/<provider_id>/` com a service role, junto com o registro em `provider_documents`; conta excluída é recusada; 60 arquivos por pasta (409 `document_limit`) |
| `background-check-purge` | agendador (`x-cron-secret`) | remove os arquivos de antecedentes cuja revogação de consentimento tem mais de 30 dias; a linha fica `purged` quando há revisão ou auditoria, senão é apagada; responde `{ purged, failed }`; agendado pela migração `20270101100002` (`docs/operacao/11-agendamento-de-rotinas.md`) |
| `request-assist` | cliente (fase 3) | transforma texto livre em pedido estruturado (ocupação, urgência, resumo) com Claude Haiku 5.5 no servidor; limite por usuário em qualquer janela de 60 minutos, compartilhado com `quote-assist` e `care-summary` (padrão 10; 429); responde 503 sem `ANTHROPIC_API_KEY`; nenhuma tela chama a função hoje |
| `quote-assist` | prestador | rascunho de itens de orçamento e texto de abertura a partir da descrição do trabalho; não grava nada e só devolve preço que aponte para um preço de referência enviado; mesma cota e mesmo 503 (contrato em `docs/arquitetura/ia-no-servidor.md`) |
| `care-summary` | família (linha de cuidado) | resumo não clínico dos relatórios de plantão dos últimos 7 dias de uma casa; mesma cota e mesmo 503 (`ia-no-servidor.md`) |
| `asaas-webhooks-sync` | administrador (JWT e `is_admin`) | confere e refaz o webhook de cada subconta com a chave dela (`GET /v3/webhooks`, depois `PUT` ou `POST`); lotes de até 50 contas (padrão 20) com `next_cursor`; `dry_run` não escreve; uma entrada `asaas_webhooks.sync` por execução (DD79, DD85); nunca chamada contra o Asaas real |

Os três assistentes (`request-assist`, `quote-assist`, `care-summary`) recusam com 403
`assist_consent_required`, antes de gastar cota ou chamar o modelo, quando a última decisão
da conta sobre o consentimento `ai_assist` não é uma concessão (DD62, DD88). Na build iOS
os assistentes não aparecem (DD78). A arquitetura e as limitações dos modelos estão em [IA no servidor](arquitetura/ia-no-servidor.md). A evolução de pedido, orçamento e Cuidado está planejada em [O20](operacao/20-roadmap-ia.md), com dados e regras de negócio validados no servidor.

Asaas: autenticação pelo cabeçalho `access_token`; valores em reais com duas
casas (converter de centavos); conferir a documentação oficial
(https://docs.asaas.com) antes de cada chamada. O pagamento por cartão usa a
página de pagamento do Asaas (`invoiceUrl`): o app nunca recebe número de
cartão, e o que o Asaas devolve é gravado sem `creditCard*` (nem o
`creditCardToken`) em `payments.raw` e `payment_events.payload`.

### Regras das funções e dependências do banco

O que o código faz além (ou diferente) da tabela acima, e o que ele espera do
banco. Mudou aqui, muda `supabase/functions` no mesmo commit.

**Corpo da requisição**

- Limite: 64 KB para JSON (`readJson`, padrão de todas as funções que leem corpo) e 256 KB para o
  webhook do Asaas (`WEBHOOK_BODY_LIMIT`). Acima disso a função responde 413 `payload_too_large`.
  O `Content-Length` declarado é conferido antes da leitura, e os bytes também são contados
  enquanto chegam, então um corpo sem tamanho declarado é cortado do mesmo jeito.

**Webhook (`asaas-webhook`)**

- O corpo do evento é só uma dica. Antes de qualquer efeito de dinheiro, a função
  lê a cobrança de novo (`GET /payments/{id}`) com a chave da conta de onde o
  evento veio e só aplica se o `status` devolvido sustenta o evento. A assinatura
  Pro vem do `subscription` da resposta do Asaas, nunca do corpo. Cobrança que
  não existe naquela conta (404) é ignorada (`ignored: unverifiable`) e vai para
  `audit_log` (`payment_event.unverified`).
- Dois tokens: a conta raiz usa `ASAAS_WEBHOOK_TOKEN`. Cada subconta recebe, de
  `asaas-onboard`, a URL `…/asaas-webhook?acct=<provider_id>` e o token
  `HMAC-SHA256(ASAAS_WEBHOOK_TOKEN, "asaas-subaccount:<provider_id>")` em hex.
  O prestador lê esse token no painel dele; ele só vale para eventos com o
  próprio `acct`, não revela o token da plataforma e não altera assinaturas Pro
  (que são cobranças da conta raiz). Trocar `ASAAS_WEBHOOK_TOKEN` exige
  registrar de novo o webhook de cada subconta. Subcontas criadas antes desta
  regra usam o token antigo e precisam ser reconfiguradas.
- Ordem: o Asaas entrega ao menos uma vez e fora de ordem. `payments.status` só
  avança (`pending → confirmed → received`); `PAYMENT_CREATED` e
  `PAYMENT_UPDATED` não mudam nada; `PAYMENT_RESTORED` só reabre cobrança
  `canceled`/`failed`; só `PAYMENT_RECEIVED_IN_CASH_UNDONE` volta um pagamento
  recebido para `pending`. Pagamento `refunded` é final.
- Pago depois do cancelamento (rede de segurança): `PAYMENT_RECEIVED`/`PAYMENT_CONFIRMED`
  confirmado no Asaas para atendimento que já está `canceled` não muda o atendimento. O
  pagamento fica gravado como recebido (`payments.raw` sem dados de cartão, como sempre), o
  `audit_log` recebe `payment.received_after_cancel` e a função pede o reembolso total
  (`POST /v3/payments/{id}/refund`, com a chave da conta de onde veio o evento; a API aceita
  só cobrança de cartão ou Pix). Se o Asaas aceita, o pagamento vira `refunded`
  (`payment.refunded_after_cancel`). Se recusa (boleto, saldo, rede), o pagamento continua
  `received` e o `audit_log` recebe `payment.refund_failed` (com o código `asaas_<status>`) para o
  administrador resolver; o evento é dado como tratado (200), não fica em repetição. Esses
  casos aparecem na lista "Exigem atenção" de `/admin/pagamentos` até o reembolso ser concluído
  (`payment.refunded_after_cancel`) ou o administrador marcar como tratado, com o motivo
  (`payment.reviewed`).
- Erros: payload inválido, evento desconhecido, cobrança desconhecida e erro que
  se repetiria a cada tentativa (SQLSTATE 22/23/42/P0, `transition_booking`
  recusando, Asaas 400/422) respondem 200 e ficam registrados (`audit_log`,
  `payment_event.failed`), para a fila sequencial do Asaas não parar. Só falha
  transitória (rede, timeout, Asaas 5xx) responde 500 e deixa `processed_at`
  nulo, para o Asaas tentar de novo.
- Assinatura Pro: `PAYMENT_RECEIVED`/`CONFIRMED` de assinatura paga ativa o Pro e
  estende `current_period_end` (nunca encurta). Pagamento atrasado de
  assinatura já `canceled` estende o período pago mas não a reativa.
  `PAYMENT_OVERDUE` grava `past_due` e `providers.plan` volta a `free` quando
  o período pago mais `PRO_GRACE_DAYS` acaba.

**Cobranças (`payments-create`, `charges-create`)**

- Idempotência: uma cobrança `pending` por atendimento (ou orçamento). A função
  devolve a existente se o método é o mesmo e o vencimento não passou; em
  `charges-create` também precisa ser **o mesmo pagador**: o cliente Asaas da cobrança
  aberta (`customer` em `payments.raw`, lido com 1 `GET` no Asaas) tem de ter
  `externalReference` `provider_client:<id>` do cliente do CRM pedido (DD108). Se o
  método mudou, o pagador é outro (ou desconhecido, ou foi removido) ou o vencimento
  passou, remove a antiga no Asaas (`DELETE /payments/{id}`), marca `canceled` e cria outra. Se o Asaas recusa remover (já paga), devolve a
  existente. Se o `insert` falha, a cobrança criada no Asaas é removida, para não
  restar cobrança sem linha em `payments`.
- Uma tentativa por vez, e procurar antes de criar (DD222). O Asaas não recebe chave de idempotência.
  Antes de criar, a função reserva a referência no banco (`claim_charge`); outra tentativa ao mesmo tempo
  recebe 409 `payment_in_progress`. Com a reserva, procura no Asaas as cobranças com a mesma referência
  (`GET /payments?externalReference`): remove as abertas que não contam aqui, recusa com `already_paid` se
  alguma está paga, e não cria nada se a procura ou a remoção falha. Se a criação fica sem resposta, a
  reserva não é devolvida: vence em 3 minutos, mais que a soma dos tempos máximos das chamadas de uma
  tentativa (15 s cada), e só então a próxima procura, remove e cria. Item da lista com outra referência
  invalida a resposta inteira, para nunca remover cobrança alheia.
- Pagador de `charges-create` (DD98, DD101, DD102): o corpo leva `provider_client_id`; nome,
  e-mail, telefone e CPF/CNPJ vêm do cadastro do cliente em `provider_clients`. Sem documento no
  cadastro, 409 `customer_document_missing`. O formulário de `/pro/cobrancas` usa o cliente já
  ligado ao atendimento ou ao orçamento, ou deixa escolher (ou criar a partir do nome e do celular
  do orçamento), salva o CPF/CNPJ só nessa coluna (`saveClientDocument`) antes de cobrar e reutiliza o
  cliente criado se a cobrança falhar e for repetida. A tela Clientes também cadastra e edita o CPF/CNPJ.
- Descrição na fatura do Asaas: `payments-create` manda sempre `WorkEasy: atendimento`.
  `charges-create` manda o campo opcional "Descrição na fatura" do prestador (até 300 caracteres,
  em `/pro/cobrancas`) quando ele vem preenchido; vazio, manda `WorkEasy: atendimento` (cobrança de
  atendimento) ou `WorkEasy: orçamento` (cobrança de orçamento). [decisão do dono]: manter o campo livre ou só o texto genérico (o
  comentário do código diz "genérico de propósito").
- Item já pago não é cobrável: `payments-create` e `charges-create` respondem 409
  `already_paid` quando já existe pagamento `confirmed`, `received`, `held` ou `released` para o
  mesmo `booking_id` (ou `quote_id`), antes de qualquer chamada ao Asaas. A tela de cobranças do
  prestador também não lista esses itens.
- Cancelar o atendimento cancela a cobrança aberta (`payments-void`): JWT do usuário, corpo
  `{ "booking_id" }`. Confere que o chamador é o cliente ou o prestador e que o atendimento está
  `canceled` (senão 409 `booking_not_canceled`); sem `ASAAS_API_KEY`, 503
  `payments_not_configured`. Para cada cobrança `pending`: `DELETE` no Asaas (404 conta como
  feito; 400/409 com a cobrança já removida também); se o Asaas mostra a cobrança paga, ela
  fica `pending` e o webhook a reembolsa (`payment.void_paid` no `audit_log`); cada cobrança
  removida grava `payment.void`. Qualquer falha de uma cobrança é devolvida como erro depois de
  tentar as outras, e repetir a chamada termina o serviço. Atendimento `own` sem chave da
  subconta no Vault → 409 `payment_key_missing`. Resposta:
  `{ booking_id, canceled, awaiting_confirmation }`. O app não chama a função quando o
  atendimento só estava `requested` (nunca teve cobrança); se a chamada falha, o cancelamento
  vale e a tela avisa “A cobrança em aberto será cancelada em breve.”.
- Índices únicos parciais no banco (`06_payments.sql`):
  `payments (booking_id) where status = 'pending'` e
  `payments (quote_id) where status = 'pending'`. A função trata a violação
  `23505` (apaga a cobrança que acabou de criar e devolve a vencedora), então dois
  cliques simultâneos não criam duas cobranças.
  Risco residual: se a função morrer entre `POST /payments` e o `insert`, a cobrança
  fica no Asaas sem linha (o `externalReference` `booking:<id>` permite
  conferir manualmente).
- Split: `percentualValue` (4 casas, arredondado para baixo) sobre o valor
  líquido, nunca `fixedValue`. Com valor fixo de `valor − comissão`, uma comissão
  menor que a tarifa do Asaas (R$ 10,00 a 12% pede R$ 8,80 de um líquido de
  cerca de R$ 8,01) era recusada ou bloqueada (`PAYMENT_SPLIT_DIVERGENCE_BLOCK`).
  A plataforma absorve a parte proporcional da tarifa.

**Assinatura Pro (`subscriptions-manage`)**

- `subscription_status` tem `pending` (assinatura criada, ainda não paga, sem mudar
  `providers.plan`); `past_due` é só "pagamento atrasado". `subscriptions-manage` grava
  `pending` ao assinar. O webhook ativa a assinatura no primeiro pagamento (`pending` →
  `active`); `PAYMENT_OVERDUE` de uma assinatura `pending` sem período pago (o primeiro
  pagamento nunca foi feito) não a muda para `past_due`: continua `pending` e a resposta traz
  `ignored: first_payment_overdue`. Quem reassina dentro de um período já pago também fica
  `pending` até o novo pagamento, com `current_period_end` mantido. A tela mostra “aguardando o
  primeiro pagamento” para `pending` e “pagamento atrasado” só para `past_due`.
- **Teste grátis** (`pro_trial_days`): quem nunca teve linha em `subscriptions` começa em
  `trialing`, com `providers.plan = 'pro'` e `current_period_end` no fim do último dia do teste
  (23:59:59-03:00); a assinatura do Asaas nasce com `nextDueDate` nesse dia, então a primeira
  cobrança só vence quando o teste acaba. Pagou: o webhook leva `trialing` a `active` e conta o mês
  a partir do vencimento. Não pagou: `PAYMENT_OVERDUE` leva a `past_due` e `providers.plan` volta a
  `free` depois do período mais os dias de carência (o ramo `first_payment_overdue` só vale para
  `pending` sem período). Cancelar durante o teste mantém o Pro até o fim dele. Quem já teve
  assinatura (inclusive cancelada) não recebe um segundo teste; a resposta traz `trial_ends_at`
  e `awaiting_payment: false`.
- O registro da nova assinatura é condicional (`claimSubscription`: insert, ou
  update só se a linha ainda é a lida): se outra requisição gravou antes, a
  assinatura recém-criada no Asaas é removida e a resposta é 409 `already_subscribed`.
- Assinar de novo dentro do período já pago (depois de cancelar) começa a cobrar
  no fim desse período, não hoje.

**Conta de recebimento (`asaas-onboard`)**

- `provider_payment_accounts.status` (texto livre) assume `creating` (reserva
  durante a criação; vira `pending_kyc` ou apaga se o Asaas recusa; reserva com mais
  de 5 minutos é retomada; a tela de Assinatura mostra o formulário de novo depois desse
  prazo, a partir de `created_at`), `pending_kyc` (criada, à espera da aprovação geral do
  Asaas, lida de novo quando o prestador abre os ganhos), `active`, `key_not_stored` e `key_not_returned`. Nos
  dois últimos a subconta existe no Asaas, mas a chave (devolvida uma única vez)
  se perdeu: a função tenta o Vault 3 vezes, grava a conta assim mesmo e as
  chamadas seguintes respondem 409 `payment_key_missing` (suporte), não
  `already_onboarded`.
- Vault: RPCs `store_provider_payment_secret(p_provider uuid, p_secret text)`
  (devolve o id do segredo e grava `api_key_secret_id`) e
  `get_provider_payment_secret(p_provider uuid)`, só `service_role`. O dado vai
  por id de prestador, nunca por nome de segredo.
- Uma conta que já existe no Asaas só é ligada a quem pede se não é, nem foi, de outro prestador: a função lê
  `provider_payment_accounts` e, para quem já saiu, o `audit_log` (`_shared/receiving-account.ts`).
  Vale na retomada, depois de um 400 e para a conta que o Asaas devolve como nova; a recusa é 409
  `onboarding_ambiguous`. Quando a linha é apagada, `private.drop_payment_secret` remove a chave do
  Vault e grava `payment_account.unlinked` com o id da subconta. O reparo à mão segue a mesma regra
  (`docs/RUNBOOKS.md`, caso 3).

**Notificações (`notify-dispatch`)**

- `claim_notifications` já soma 1 em `attempts`; a função grava esse valor sem
  somar de novo (5 tentativas no total, espera de 1, 4, 9 e 16 minutos). O lote
  tem orçamento de 100 s (`budgetMs`) e cada requisição é limitada pelo que
  sobra; as linhas reivindicadas e não enviadas voltam para `queued` sem gastar
  tentativa (`released` no resumo). Falha ao gravar uma linha é registrada e não
  derruba o lote.
- `notifications.params` vem dos gatilhos do banco e não traz tudo que o modelo
  usa. A função completa por id (`booking_id`, `request_id`, `payment_id`,
  `shift_id`): nome da ocupação, da outra parte (visto de quem recebe), de quem
  pagou e do bairro; `orcamento_respondido` lê `title`/`status`. O valor que já
  estiver em `params` com o nome do modelo tem prioridade. Entidade que sumiu
  falha a linha uma vez; erro de banco na consulta é tentado de novo.
- Linhas que ficaram em `sending` (função encerrada à força) são retomadas pelo próprio
  `claim_notifications` quando `claimed_at` tem mais de 10 minutos (sem somar tentativa);
  a função não precisa tratá-las de forma especial: elas chegam como qualquer lote, com o
  `attempts` já contado.

**Conta (`account-delete`, `account-export`)**

- `data_requests.status` é `pending | processing | completed | failed`.
  `account-delete` cria `processing`, termina em `completed` (ou `failed` se algo
  para antes de anonimizar). Não existe status `anonymized`.
- A pasta `provider-documents/<user_id>/` é esvaziada pela função (Storage API,
  qualquer profundidade) depois de cancelar o dinheiro e antes de `anonymize_user`,
  que recusa com `storage_not_empty` enquanto houver arquivo.
- Cancelar no Asaas vem antes de anonimizar e pode ser repetido (404 conta como
  feito). Cobrança paga nesse intervalo responde 409 `payment_in_progress`.

**Expurgo diário (pg_cron, 03:00)**

- `run_retention_purge()` (migrações `20261118200002` e `20261118600002`) apaga as provas de consentimento com `retain_until` vencido (`consent_proofs`), os eventos de acesso com mais de 6 meses (`access_events`, leitura só de administradores) e os eventos de uso do assistente com mais de 1 dia (`assist_usage_events`). A migração agenda `retention-purge-daily` quando o pg_cron existe; a verificação do agendamento em produção é ação do dono.

**Auditoria**

- As funções SQL gravam por `private.audit(...)`, e as Edge Functions gravam por `log_event(p_action, p_entity, p_entity_id, p_data)` com a service role,
  nunca por insert direto em `audit_log`. Com a service role o `actor_id` fica
  nulo e `data.via = 'service'`; quem pediu a ação vai em `data.requested_by`.

**Assistente (`request-assist`)**

- Nenhuma tela chama `request-assist` hoje: o cliente só chama `quote-assist` e `care-summary`
  (`services/aiAssist.ts`).
- Modelo `claude-haiku-5-5` (classificação curta), sem raciocínio, esforço
  baixo, `max_tokens` 700, saída estruturada (`output_config.format`). O Haiku
  5.5 não tem fallback de recusa no servidor: recusa vira "preencha
  manualmente" (422).
- Limite de `ASSIST_HOURLY_LIMIT` chamadas por usuário em qualquer janela de 60 minutos, somadas
  entre os três assistentes (padrão 10; 429 `assist_rate_limited`; limite 0 desliga o assistente
  sem consultar o banco). A cota é consumida **antes** da chamada ao modelo por
  `take_assist_quota(p_user uuid, p_limit int) returns boolean` (migração
  `20261118500001_assist_quota_sliding_window.sql`, só `service_role`, `security definer`,
  `search_path` vazio): sob uma trava por usuário, conta as chamadas concedidas nos últimos 60
  minutos na tabela `assist_usage_events` (`user_id`, `used_at`; RLS ligada e nenhuma política nem
  grant para usuários) e grava uma nova só quando a contagem está abaixo do limite. Devolve `true`,
  ou `false` sem gravar nada quando a janela esgotou; por causa da trava, uma rajada simultânea não
  passa do limite. A janela é deslizante: cada chamada sai da conta 60 minutos depois de concedida.
  A mesma função apaga as chamadas do próprio usuário com mais de 2 horas.
  Falha do banco ao consumir a cota vira erro 500 e o modelo não é chamado. A tabela
  `assist_usage` (contador por hora da versão anterior) não é mais gravada; as linhas com mais de
  1 dia são apagadas por `workeasy-expire-stale`.
- O catálogo é lido em páginas de 1000 linhas (`max_rows` do PostgREST), até
  20 000 linhas.

**CORS**

- Origens fixas: apps nativos (`capacitor://localhost`, `https://localhost`,
  `http://tauri.localhost`, `tauri://localhost`) e `SITE_URL`. Os servidores de
  desenvolvimento (`localhost:3000`, `127.0.0.1:3000`) só entram com o Asaas
  sandbox ou `ALLOW_DEV_ORIGINS=true`.

## Frontend

### Camada de dados

- `lib/supabase.ts`: `export const supabase: SupabaseClient<Database> | null`
  (null sem `VITE_SUPABASE_URL`). `export const backendEnabled: boolean`.
- `contexts/AuthContext.tsx`: com backend, sessão real do Supabase Auth
  (`user`, `profile`, `provider`, `isAdmin`, `signInWithOtp`, `verifyOtp`,
  `signOut`); sem backend, o seletor de papéis da demonstração continua.
- `services/*.ts`: uma função por operação, sempre tipada, sempre lançando
  `AppError` (`lib/errors.ts`) com mensagem pt-BR. Ex.: `services/requests.ts`
  exporta `createRequest`, `listMyRequests`, `listProposals`, `acceptProposal`.
- Leitura de dados nas telas: hooks simples (`useAsync`) ou `use()` com
  Suspense; nada de biblioteca nova sem necessidade.

### Textos e chaves de interface

- Textos de tela em `copy/<área>/<tela>.ts`, erros com próxima ação em
  `copy/comum/erros.ts` e `ERROR_ACTIONS`: [textos.md](arquitetura/textos.md).
- Cada tela tem uma versão só. A escolha entre a antiga e a nova (`ui_journeys`,
  `?ui=`) saiu com as telas antigas (DD250). Chaves `surface_*` em
  `platform_settings` tiram partes do menu sem apagar nada
  (`components/navItems.ts`, `lib/useRidesShown.ts`). O lado do menu (quem precisa
  ou quem trabalha) segue a página aberta (`sideOf`).

### Rotas novas

| Rota | Quem | Tela |
|---|---|---|
| `/entrar` | todos | login por código (e-mail ou SMS; abas escolhidas por `VITE_LOGIN_METHODS`); depois do código, os termos e a idade, só para quem ainda não aceitou |
| `/conta` | logado | dados, consentimentos, bloqueios, exportar dados, excluir conta |
| `/excluir-conta` | público | como excluir a conta e o que acontece com os dados (exigência das lojas); a exclusão em si é em `/conta` |
| `/legal`, `/termos`, `/privacidade`, `/sac` | público | textos jurídicos (`config/legal.ts`); com aviso de rascunho enquanto `VITE_LEGAL_STATUS` não for `vigente` |
| `/para-profissionais`, `/para-familias`, `/como-funciona` | público | páginas de captação (`pages/captacao/`) |
| `/pedido` | cliente | pedido guiado: ocupação (busca), bairro, descrição, datas; sem backend gera mensagem de WhatsApp para a operação |
| `/pedidos`, `/pedidos/:id` | cliente | meus pedidos, propostas recebidas, aceitar |
| `/atendimentos`, `/atendimentos/:id` | cliente/prestador | detalhes, pagar, cancelar, concluir, avaliar |
| `/p/:slug` | público | página própria do prestador |
| `/agendar/:slug` | cliente | agendamento direto em horário livre |
| `/orcamento/:token` | público | orçamento para o cliente aceitar ou recusar; versão para imprimir/salvar PDF |
| `/pro` | prestador | painel: hoje, próximos atendimentos, pedidos abertos, pendências do cadastro |
| `/pro/cadastro` | prestador | onboarding: ocupação, registro, bairros, documentos exigidos pela política; a autorização de antecedentes grava `background_check` antes do primeiro envio dessa certidão |
| `/pro/servicos`, `/pro/agenda`, `/pro/pedidos`, `/pro/orcamentos`, `/pro/clientes`, `/pro/cobrancas`, `/pro/assinatura` | prestador | ferramenta Pro |
| `/pro/plantoes` | cuidador | plantões oferecidos, check-in/out, relatório do dia (`pages/pro/plantoes/routes.tsx`) |
| `/cuidado`, `/cuidado/plantoes`, `/cuidado/plantoes/:id`, `/cuidado/relatorios` | família | casa e assistido, plantões, detalhe do plantão, relatórios e resumo da semana |
| `/admin` | admin | painel com as métricas |
| `/admin/prestadores` | admin | lista pesquisável de prestadores (nome, situação, ocupações): fila de análise (padrão) ou todos, por situação |
| `/admin/prestadores/:id` | admin | detalhe: documentos que a política exige por ocupação e o estado de cada um, registro informado, aprovar ocupação, aprovar, suspender e reativar prestador (motivo obrigatório), revisar documentos |
| `/admin/disputas`, `/admin/pagamentos`, `/admin/auditoria`, `/admin/lgpd` | admin | contestações, cobranças (no topo, "Exigem atenção": reembolso recusado e pagamento recebido depois do cancelamento ainda sem tratamento, com link para o pagamento e a ação "marcar como tratado" com motivo), histórico de ações (o prestador de cada linha leva ao detalhe), pedidos de dados |
| `/admin/denuncias` | admin | fila de denúncias de perfis, avaliações e pedidos; encerrar com providência ou arquivar, com anotação |
| `/admin/configuracoes` | admin | `platform_settings`; comissão e pagamento retido ficam desligados e dependem de parecer jurídico e de conta Asaas configurada; seção "Lançamento" com `care_line_open` e `pilot_neighborhoods` (DD76) |
| `/categorias`, `/categorias/:slug`, `/servicos/:slug` | público | catálogo por área e por serviço (pré-renderizadas) |
| `/servicos/:slug/:bairro` | público | página de SEO por ocupação e bairro (pré-renderizada) |

As rotas de demonstração atuais continuam (`pages/prototype/routes.tsx`). Telas novas vivem em
`pages/<área>/` e cada área exporta seu bloco de rotas em
`pages/<área>/routes.tsx`, ligado em `AppShell.tsx`. As rotas da linha Cuidado (`/cuidado/*` e
`/pro/plantoes`) só são registradas fora da build de loja (`features.careLineInBuild`; DD59, DD71):
numa build com `VITE_STORE_BUILD` elas caem na rota `*`, que volta para `/`. Fora da loja, o menu
só mostra a linha para quem tem `care_access()` ou quando `care_line_open` é verdadeiro.

### Troca do HTML estático

As páginas de catálogo pré-renderizadas (`/categorias`, áreas, serviços e serviço por bairro) chegam
com o texto dentro de `<div id="root">`. O `index.tsx` chama `mountWithStaticHandoff`
(`lib/staticHandoff.ts`): o React monta num contêiner oculto ao lado do estático, que fica na tela
até a rota estar pronta (`HandoffReady` e `HandoffPending`, em `components/HandoffMarks.tsx`), e a
troca é única, preservando foco (o link equivalente é procurado primeiro no `<main>`) e rolagem
(DD96, DD106). Não há `hydrateRoot`. Se a rota não fica pronta em 15 s, a troca acontece assim
mesmo. Se o `ErrorBoundary` captura um erro antes da troca (um chunk que não carrega), a troca é
cancelada: o estático fica, com foco e rolagem intactos, e um aviso `role="status"` oferece
"Recarregar" (DD108). Sem página estática (demais rotas) ou nos apps nativos (rota por hash), o
React monta direto. Medições e detalhes: `docs/arquitetura/seo-pwa.md`, seção 10.1.

## Testes e CI

- **pgTAP** (`supabase test db`): para cada tabela, RLS de leitura e escrita por
  papel (anon, cliente, outro cliente, prestador, outro prestador, admin); cada
  trigger e cada função de regra (trava trabalhista, limite de propostas,
  transições, comissão, avaliação, exclusão de sobreposição, orçamento por token,
  anonimização, auditoria só-insert).
- **Vitest**: serviços (cliente Supabase simulado), lógica pura das Edge
  Functions, telas principais com Testing Library.
- **Integração** (`npm run test:integration`, exige a stack local de pé: `supabase start`):
  Vitest com `vitest.integration.config.ts` (ambiente node, `test/integration/**/*.test.ts`, um
  arquivo por vez) falando com o Supabase real por `@supabase/supabase-js`, sem mocks. A URL e as chaves
  vêm de `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY`; se faltar alguma, o
  teste roda `supabase status -o env` e, com a stack parada, falha antes de começar com uma mensagem
  que diz como subir. A chave de serviço existe só nesses testes (ela reproduz o webhook e a
  anonimização, que são da service role). Cada arquivo cria os próprios usuários pela API admin do Auth
  (e-mail confirmado, senha de teste) e remove tudo no fim, inclusive pagamentos, atendimentos e arquivos
  do Storage de teste; o `audit_log` é só de inserção e guarda a trilha. As ocupações vêm da política
  (`occupation_policies`), não de slugs fixos: uma doméstica (`labor_lock`, sem registro profissional) e
  uma regulamentada (`registro_profissional`), então os mesmos testes valem para o catálogo pequeno e
  para o grande. Os testes não entram em `npm test` (o `vite.config.ts` os exclui).
  - `marketplace-flow.test.ts`: pedido do cliente; cadastro do prestador, documentos da política,
    análise e aprovação por um admin; `open_requests_for_me` sem contato do cliente; propostas e
    `proposal_limit`; `accept_proposal`; trava trabalhista na semana ISO de São Paulo (2 dias passam, o
    terceiro e o domingo à noite falham com `labor_lock`, a semana seguinte passa, outro cliente não é
    barrado); pagamento como o webhook faz (service role grava `payments` e chama `transition_booking`),
    conclusão, liberação e avaliação só depois do pagamento; vazamento (outro cliente, outro prestador
    e anônimo não leem `profiles`, `bookings`, `payments`, `provider_documents`, `requests` nem os
    arquivos do Storage); orçamento público por token; pedidos de exportação e exclusão, e
    `anonymize_user` preservando o registro financeiro.
  - `regulated-provider.test.ts`: ocupação regulamentada, registro informado/confirmado/rejeitado,
    documentos exigidos, revogação da aprovação quando um documento é rejeitado.
  - Limites: o Auth local aceita 30 logins por 5 minutos por IP (`[auth.rate_limit]`); uma execução usa
    cerca de 10, e o helper espera e tenta de novo se o limite for atingido. As Edge Functions não sobem
    nesse teste (têm Vitest e Deno próprios, `deno check`, `deno lint` e o ponta a ponta).
- **CI** (`.github/workflows/web-ci.yml`, com os mesmos filtros de caminho): `web` (lint, typecheck,
  Vitest, build, `npm run check:size`, `npm run check:store-bundle -- --store none`,
  `npm run check:app-links` e a varredura de segredos do bundle com `scripts/check-bundle-secrets.mjs`); `database` (`supabase/setup-cli` na versão do `package.json`, `supabase start -x
  studio,imgproxy,logflare,vector,supavisor,realtime,edge-runtime`, `supabase test db`,
  `npm run test:integration` com as variáveis de `supabase status -o env`, e a conferência de que
  `lib/database.types.ts` é igual ao que `supabase gen types typescript --local` gera agora; o
  teste falha com a diferença), `functions` (`deno check --frozen` e `deno lint` com
  `supabase/functions/deno.json`, e `deno test` com `supabase/functions/_test/deno.json`, Deno 2.9.6)
  e `functions-e2e` (stack local com o edge-runtime e `npm run test:e2e-functions`). A CLI do
  Supabase é a 3.4.0 do `package.json`, conferida pelo próprio job.
- **Regra de migração (única).** Migração já aplicada ou mesclada não se edita. Mudou algo no
  banco: crie uma migração nova, rode `npx supabase db reset`, `npm run db:test` e
  `npm run db:types`, e faça o commit do arquivo gerado. Editar a migração só vale enquanto ela
  ainda está no próprio branch e nunca foi aplicada fora da máquina de quem a escreveu.
- **"Fase" tem dois sentidos.** Neste documento, "fase 3" é etapa de construção (SEO pré-renderizado
  e IA no servidor, já implementados). Nos documentos de operação (`docs/operacao/01` e `08`),
  "Fase 1" a "Fase 4" são etapas de lançamento. Um não corresponde ao outro.

## Mobilidade opcional dos prestadores

**Proposta técnica de D13.** M1 registra a coordenação humana por canais autorizados do operador. M2 automatiza somente as capacidades contratadas e testadas para a conta WorkEasy. Em 27/11/2026, a base auditada `a38d7ce` contém os fluxos de serviço abaixo. O contrato de mobilidade, as tabelas e os controles desta seção são entregas futuras. [Decisão D13](DECISOES.md) · [Roadmap, fluxos e dependências externas](operacao/15-mobilidade-de-prestadores.md)

| Entrada existente no produto | Uso na extensão proposta |
|---|---|
| Supabase Auth, participantes de `bookings`, aprovação por `occupation_policies`, `availability`, `time_off`, `available_slots` e `transition_booking` | Vincular a mobilidade ao atendimento escolhido. Verificar aprovação, duração, origem de saída, janela de chegada e tempo até o compromisso seguinte. Revalidar no aceite sob o bloqueio de agenda do profissional. [Agenda](../services/proAgenda.ts) · [Transição no servidor](../supabase/migrations/20261118600013_transition_reactivation_checks_shifts.sql) |
| Asaas, integração com split da carteira do prestador, `payments`, `payment_events` e assinaturas | Hoje `payments-create` aceita o cliente de um atendimento `platform` aceito, usa `booking.price_cents`, `platform_fee_cents`, referência `booking:<id>` e cria a cobrança com `escrow: false`. O webhook financeiro pode mover o atendimento. Manter a referência e o preço do serviço restritos a honorários. [Cobrança](../supabase/functions/payments-create/handler.ts) · [Webhook Asaas](../supabase/functions/asaas-webhook/handler.ts) |
| `notify-dispatch`, administração e `open_support_task` | Enfileirar confirmação, alteração e ETA com contato confirmado e conteúdo mínimo. Remeter incidentes à equipe por interface com papel restrito. Hoje a fila de tarefas de suporte é privada do servidor. [Notificações](../supabase/functions/notify-dispatch/handler.ts) · [Fila existente](../supabase/migrations/20261110500003_support_tasks.sql) |
| `platform/geolocation.ts` e check-in de Cuidado | O dispositivo consulta uma posição quando solicitada. No plantão, o banco arredonda a coordenada a três casas com consentimento. A previsão do piloto vem de confirmação humana ou de consulta ao operador, com fonte e horário de atualização. [Localização](../platform/geolocation.ts) · [Check-in](../supabase/migrations/20261118300001_checkin_round_location.sql) |

### Objetos e estados propostos

| Registro | Identidade, mutações permitidas e vínculo |
|---|---|
| Parceiro e política comercial | Conta comercial, ambiente, cobertura, instrumento e vigência, capacidades, modalidades autorizadas e limites por região e ocupação. Os controles no servidor distinguem módulo, cotação, reserva real e monetização. Cada controle começa desligado. A distinção permite oferecer só repasse admitido ou subsídio autorizado, e interromper novas reservas mantendo consulta, cancelamento e conciliação das corridas abertas. |
| Rascunho de oferta | O servidor atribui um ID estável à consulta do pedido e da proposta (`request_id`, `proposal_id` quando existir) ou ao rascunho identificado do agendamento direto. Permite cotar e mostrar alternativas, preço do serviço, transporte, total e limites antes do aceite. Versões recusadas, vencidas e de propostas preteridas só geram histórico de oferta. |
| Solicitação executável e trechos | Ao confirmar o atendimento, vincular de forma idempotente a versão aceita do rascunho ao `booking_id`, conferindo origem, partes, janela e aceites de transporte. Um atendimento é dono de um único itinerário. Cada posição nesse itinerário tem UUID, sequência estável, direção (ida, retorno ou continuação), janela, veículo e ponto indicado. A continuação tem um único atendimento dono e referência privada ao outro. Cada cliente vê a sua parte. Registrar o retorno efetivo mesmo quando exige nova autorização. |
| Cotação e aceite | Versões imutáveis com parceiro, conta, validade, moeda, estimativa discriminada por trecho e adicional, teto de cada pagador e condições aceitas de espera/cancelamento. Guardar IDs das versões, quem aceitou, papel e instante de cada aceite do pagador e do prestador. Endereço, horário, profissional, instrumento ou despesa além do autorizado exigem proposta atualizada e os aceites afetados antes de novo compromisso. |
| Tentativa e evento | Cada tentativa pertence a um único trecho e registra modo, intenção, chave estável, referência externa, estado, horários e origem da evidência. Eventos preservam instante do fato e do recebimento. Embarque, desembarque, chegada ao endereço do serviço, início e fim do atendimento são eventos distintos. |
| Lançamentos, conciliação e ocorrência | Por componente e trecho, registrar quem deve a quem, valor autorizado, estimado, efetivo, cobrado, liquidado, estornado e subsidiado. Ajuste referencia o lançamento anterior e o motivo. Conciliar com recibo de operador, transação de PSP ou comprovante do pagador direto. Divergências têm dono, prazo e resolução documentada. |

Valores em centavos inteiros acompanhados de moeda (BRL no piloto). Persistir instantes em `timestamptz` e exibir as janelas em `America/Sao_Paulo`. Preservar os termos e preços aceitos, mesmo após expiração ou nova negociação com o operador.

- **Atendimento** segue a máquina existente de `booking_status`. O profissional inicia e conclui o serviço pelas transições autorizadas. O cliente pode liberar ou contestar nas condições atuais. Os eventos de transporte só atualizam o trecho.
- **Trecho** passa por cotação, autorização, reserva solicitada, confirmação, embarque, desembarque e conclusão pelo operador. Indisponibilidade, falta e cancelamento confirmado têm resultado e evidência próprios. Uma reserva de resultado desconhecido ou um cancelamento aguardando confirmação mantêm a tentativa em aberto. O desembarque pode anteceder a chegada ao endereço.
- **Financeiro** acompanha cada obrigação do transporte em separado, da autorização à cobrança, liquidação e conciliação. Falha de cobrança, disputa e estorno parcial ou integral identificam o componente e conservam o custo devido. O serviço mantém seus próprios estados de pagamento. O retorno pode estar pendente mesmo após liquidação da ida.

### Praças e moedas

`public.markets` guarda cidade, idioma, moeda e fuso; pedidos, propostas, atendimentos, cobranças, orçamentos e cadastros apontam para a praça (FD-08, DD221). Só São Paulo existe. Regras, requisitos de cadastro e o que falta para uma segunda praça: `docs/arquitetura/pracas-e-moedas.md`.

### Contrato de provedor de pagamento

`supabase/functions/_shared/payment-provider/` separa o código que cobra do provedor que guarda o dinheiro (FD-13, DD220). Hoje há um provedor, o Asaas, e um consumidor inteiro, `payments-create`. `charges-create` usa o contrato só nas etapas que divide com ele.

| Arquivo | Papel |
|---|---|
| `contract.ts` | Operações, capacidades, resultados e o formato do aviso (webhook) normalizado |
| `asaas.ts` | Traduz o contrato para `asaas-client.ts`, com os mesmos pedidos de antes |
| `selector.ts` | Escolhe o provedor pela praça. Praça sem provedor responde `payments_not_configured`; nunca cai em outro |
| `simulated.ts` | Provedor em memória, só para testes. Nenhuma praça o nomeia |

- **Valores em centavos inteiros.** Só o adaptador converte para o formato do provedor. Valor que não fecha em centavos volta nulo.
- **Três respostas:** feito, `refused` (nada aconteceu) e `unknown` (pode ter acontecido). Tempo esgotado, erro 5xx, conexão cortada e resposta ilegível são `unknown`.
- **Chave de idempotência obrigatória** ao criar ou mover. O adaptador do Asaas declara `nativeIdempotency: false`, porque o cliente não envia chave: quem protege é a reserva `claim_charge` e a cobrança aberta única por atendimento, no banco. A chave identifica a tentativa, e não a intenção, porque a sobra de uma tentativa anterior é removida antes.
- **Criação sem resposta:** `findCharges` procura pela referência. `withChargeClaim`, `createClaimedCharge` e `clearLeftovers`, em `payments-create/handler.ts`, valem também para `charges-create` (DD222). **O que sobra:** se o Asaas registrar a cobrança mais de 3 minutos depois do pedido, ou se ninguém tentar de novo, ela fica aberta lá sem linha aqui. Ninguém recebe o link dela, e um pagamento gera o alerta `payment_event.unknown_payment`.
- **Fora das capacidades,** a operação responde `unsupported` e nada sai do servidor. No Asaas, são recebedor (continua em `asaas-onboard`), repasse (QT-12) e custódia.
- **Banco:** `payments.provider` (padrão `asaas`) e `payments.provider_ref`, gerada a partir de `asaas_payment_id`. O registro próprio continua a fonte da verdade.
- **Aviso normalizado** (`PaymentProviderEvent`): provedor, id do evento, referência da cobrança, estado e instante. Regras para quem o usar: conferir o remetente antes de ler o corpo; id único por provedor; tratar o aviso como pista e reler a cobrança antes de reconhecer dinheiro. `asaas-webhook` ainda não o usa.
- **Catraca:** `test/functions/asaas-imports-ratchet.test.ts` recusa função nova que fale direto com o Asaas. As listas só diminuem.

Para um segundo provedor: um adaptador, uma linha em `selector.ts`, e uma migração que amplia os códigos aceitos e troca a expressão de `provider_ref`.

### Contrato de fornecedor e recuperação

`MobilityProvider` opera exclusivamente no backend. Cada adaptador declara as capacidades da conta e do ambiente, incluindo agendamento, retorno, consulta por referência, recibo e eventos, com as limitações do instrumento comercial. O adaptador assistido leva a ação ao plantonista responsável e guarda o protocolo do canal permitido. O simulador usa credenciais, dados e referências isolados, e marca telas, eventos e extratos como simulação. Uma integração aprovada usa apenas as capacidades habilitadas pelo operador. [Dependências e fontes oficiais](operacao/15-mobilidade-de-prestadores.md)
Em 13/12/2026 existe em `supabase/functions/_shared/ride-providers/` uma primeira forma deste contrato, com seletor de menor preço e fornecedor simulado, sem uso por função publicada. A busca de endereços e a entrada direta para outros aplicativos estão em [Busca de endereços e outros aplicativos de corrida](arquitetura/enderecos-e-outros-aplicativos-de-corridas.md).


| Operação | Entrada mínima | Resultado |
|---|---|---|
| `quote` e `availability` | Região, pontos e janelas necessários, veículo, equipamento, trechos, retorno ou continuação | Disponibilidade informada, origem e validade, estimativa e possíveis adicionais ou capacidade indisponível. |
| `schedule` | Trecho, versão aceita, teto, chave da intenção, dados mínimos do passageiro | Confirmação com referência, recusa confirmada ou resultado desconhecido. Guardar a tentativa antes da chamada. |
| `status` | Identificador externo ou referência da tentativa | Estado conhecido, fonte, horário, ETA ou indisponibilidade da previsão. |
| `cancel` | Referência, motivo e chave própria da intenção | Cancelamento confirmado com custo conhecido ou a apurar, recusa ou confirmação pendente. |
| `finalCost` e `receipt` | Referência do trecho/conta | Cobrança final discriminada, moeda e identificador do comprovante, ou apuração pendente. |
| `receiveEvent` | Envelope recebido na entrada autenticada e vinculada ao ambiente e conta | Evento normalizado com referência, ID estável, instante e estado. Sem eventos contratados, consultar por capacidade ou recuperar manualmente. |

1. A passagem de cotação a reserva exige atendimento confirmado no servidor, preço válido apresentado, aceite do transporte pelo prestador e autorização da mesma versão por cada pagador. Na aceitação de proposta, confirmar o `booking` criado por `accept_proposal`. No agendamento direto, aguardar o aceite pelo profissional. Em transação, conferir vínculo, agenda, cobertura, política, limites disponíveis e controle de reserva real. Promover o rascunho uma única vez e gravar a intenção antes da contratação. Se o atendimento for cancelado durante o envio, bloquear novos envios e apurar a tentativa em curso pelo procedimento de cancelamento.
2. O banco resolve a posição canônica pela chave única `(ambiente, booking_id dono, sequência do itinerário)`. A sequência nasce de uma etapa de deslocamento explicitamente prevista ou acrescentada com os novos aceites. Atualização de tela, reenvio, recotação, troca de parceiro e ajuste financeiro reutilizam a posição, inclusive se um cliente enviar outro UUID. Em transação, travar essa posição e admitir uma única tentativa em curso, abrangendo reserva enviada, resultado desconhecido e cancelamento pendente. Uma posição já atendida devolve o resultado gravado. Um deslocamento adicional legítimo, ainda que na mesma direção, recebe outra sequência e autorização.
3. Carregar a intenção confirmada no banco antes do envio externo. Quando disponível, usar a mesma chave de idempotência e a referência do pedido no parceiro. Em timeout ou queda antes de gravar a resposta, consultar pela referência ou obter confirmação humana auditável. Até confirmar inexistência ou encerramento da tentativa anterior, manter o bloqueio inclusive para troca de parceiro. Eventos tardios e segmentos conflitantes seguem para ocorrência.
4. Validar assinatura ou mecanismo exigido pelo parceiro, corpo recebido, remetente/conta e controle de replay previsto. Após verificar o corpo bruto em memória, persistir na caixa de entrada apenas os campos normalizados necessários, com unicidade por ambiente, conta e ID de evento. Confirmar recebimento após persistência. Aplicar por transação a transição permitida e marcar processamento. Na reentrega, retomar se incompleto. Descartar regressão de estado, consultar o operador quando eventos conflitarem e manter a evidência. Deduplicar notificações e lançamentos derivados por evento ou intenção.
5. Associar cobrança e repasse à obrigação financeira canônica e estorno à transação original mais a instrução específica de ajuste. Cada operação tem chave única estável entre chamadas, independente de novo UUID de trecho ou troca de parceiro. Estorno e recotação preservam o histórico de tentativas do itinerário. Autorizar no servidor, gravar antes da chamada, consultar confirmação do PSP e conciliar antes de repetir. Se o operador recebe diretamente do pagador, registrar o documento externo e somente a remuneração devida ao WorkEasy. Se a plataforma recebe, manter obrigação ao operador e ajustes discriminados. Aplicar D5/D6 só ao serviço e exigir as condições independentes do PSP, comissão, custódia e contrato do operador. [Modelo econômico e livros](operacao/09-modelo-financeiro.md) · [Condições comerciais](DECISOES.md)

### Acesso, implantação e evidência

- Pontos precisos ficam em área privada separada, com autorização pelo vínculo, finalidade e função. Operador recebe somente o necessário a cada trecho. Cliente recebe a ETA, seu horário de atualização e os eventos pertinentes. A projeção do cliente omite ponto de origem do profissional, itinerário de terceiros e dados financeiros de outros pagadores. Enviar ao parceiro o contato mínimo combinado do passageiro, sem anotações clínicas, honorários ou dados de outros serviços. Omitir esses dados nas notificações e na telemetria. Plantonista acessa apenas os casos atribuídos. Auditar leitura sensível, decisão, ator e motivo usando referências internas. Credenciais de sandbox e produção distintas permanecem no backend.
- Proposta para o M1, sujeita à revisão jurídica, prevê expurgar o ponto preciso em até 24 h do fechamento do último trecho ou da recusa/expiração de cotação sem reserva. Ligações e eventos da tentativa usam referências para conciliação. Se a reserva ou o custo continuar incerto, descartar o ponto assim que sua finalidade operacional terminar e resolver a ocorrência por referência à conta e ao protocolo. Preservação individual exige finalidade, base, dado mínimo, responsável e data final. O recibo financeiro minimizado tem guarda própria. [Política proposta](juridico/03-politica-de-privacidade.md) · [Registro OP-29](juridico/07-registro-das-operacoes-de-tratamento.md)
- Aplicar lista permitida de campos antes de gravar webhooks e respostas. Sanitizar filas de repetição e filas de mensagens com falha definitiva, contexto de erro, logs e anexos de suporte. Usar repositório temporário separado para os pontos, fora das cópias duráveis de aplicação, inclusive para a coordenação assistida. Confirmar a política de backup, acesso e expiração do fornecedor. Manter o registro mínimo de expurgo sem coordenadas. Após restauração, reaplicar descartes e bloqueios de acesso antes de reabrir o sistema, inclusive para ofertas recusadas, vencidas ou abandonadas na expiração.
- Introduzir tabelas, grants, RLS e RPCs por migrações aditivas, mantendo clientes antigos e atendimentos históricos operáveis sem mobilidade. Publicar leitores antes dos escritores. Ensaiar reversão de função contra o esquema novo e desligamento seletivo com trechos em aberto. O servidor deve continuar recebendo eventos, conciliando e prestando suporte a obrigações existentes após suspensão comercial. [Recuperação](RUNBOOKS.md#mobilidade-opcional-dos-prestadores)
- Antes de reserva real, usar pgTAP para grants/RLS e unicidade, testes de handlers com falhas injetadas e integração contra Supabase local para os casos abaixo. Homologar o contrato da conta em ambiente autorizado e guardar recibo e conciliação da fase real como evidência separada. [Portões e critérios](operacao/08-metricas-e-portoes.md)

| Cenário futuro de integração | Resultado a demonstrar |
|---|---|
| Cotar antes de `accept_proposal` ou do aceite do agendamento direto. Recusar, expirar ou aceitar proposta concorrente. Em outra oferta, perder a resposta ao aceite e recarregar. | O preço é visível antes do aceite. O operador recebe zero pedidos de reserva para rascunho sem atendimento confirmado e aceites correspondentes. A repetição promove a proposta escolhida ao mesmo itinerário uma única vez. |
| Duas sessões usam UUIDs diferentes para reservar a mesma ida. O operador aceita e a resposta se perde. Em paralelo há recotação, troca de operador e pedido de estorno. | Um único envio de reserva e uma única posição. Resultado incerto mantém bloqueio em todos os canais. Repetir o ajuste produz no máximo um estorno para a mesma instrução. Uma nova etapa autorizada na mesma direção ocorre em sua própria sequência. |
| Entregar webhooks duplicados e fora de ordem, concluir corrida sem serviço e cancelar após embarque. Consultar o caso como participante de outro atendimento, conta de outro operador e cliente de outro ambiente. | Eventos convergem, custo confirmado permanece devido e honorários seguem o serviço. Terceiros não obtêm acesso a localização ou finanças. |
| Usar um ponto sintético identificável em cotação expirada, recusa, corrida concluída e reserva incerta. Induzir falha de processamento, executar expurgo e restaurar cópia em ambiente isolado. | Verificar tabelas, filas, payloads, logs, anexos e restauração. O ponto some no prazo e deixa de existir antes disso quando sua finalidade termina. Recuperar os casos pela referência sem reter trajeto. Exercitar também a guarda individual autorizada e seu descarte no vencimento. |

## Rede direta de motoristas

A D14 acrescenta a capacidade de motorista à conta existente. A implementação usa RPCs do Supabase para validar identidade, habilitações e limites. O navegador envia uma intenção com chave estável, identificador do atendimento quando aplicável, pontos de encontro, trechos e pagadores. Na rede real a mesa assume a medição dos pontos exatos, registra fonte, distância viária e duração e libera aquela rota por 30 minutos. No serviço vinculado, o cliente informa o ponto do serviço e o profissional informa o seu; a visão do cliente resguarda o endereço de saída do profissional. O banco liga a cotação a essa medição e calcula valores em centavos pela tabela própria vigente. Só a equipe de implantação provisiona rotas e tarifas do ambiente real. O ensaio usa pontos públicos sintéticos de Saúde, Jabaquara e Vila Mariana. O endereço e o horário de um atendimento existente continuam sob sua política de acesso. [Domínio](../supabase/migrations/20261127000101_direct_ride_network.sql)

| Entidade e interface | Comportamento observável |
|---|---|
| `ride_drivers`, dossiê e veículo | Aprovação em papel distinto, validade documental, veículo e seguro. Arquivos são privados. A projeção de identidade do motorista para o passageiro dura o trecho pertinente. O cliente do serviço tem acesso à previsão apropriada ao seu papel. |
| Cotação e consentimento | `ride_quote` retorna versão, validade e limites. `ride_consent` registra passageiro e pagadores necessários antes de criar a viagem. `ride_dashboard` projeta dados diferentes para passageiro, pagador, motorista e revisor. A corrida avulsa dispensa atendimento artificial. |
| `rides`, `ride_legs`, ofertas e eventos | Cada trecho tem janela própria. A elegibilidade do condutor considera habilitação, agenda, conflitos com outros trechos e recusa. O servidor serializa o aceite e protege contra sobreposição. Atribuição incerta conserva a obrigação até a conciliação. |
| Localização, push, mapa e recibo | O motorista autoriza compartilhamento no trecho. O envio usa transporte HTTP nativo, com rejeição de posição sem vínculo, antiga ou posterior ao encerramento. A ETA explicitamente informada pelo motorista tem validade. Configurar mapa e tráfego licenciados no domínio WorkEasy (no app nativo, a origem HTTPS pública de `VITE_SITE_URL`), em `VITE_RIDE_TILE_PATH` e atribuição em `VITE_RIDE_MAP_ATTRIBUTION`. Somente o passageiro embarcado vê a posição recente. O recibo usa sua própria classe de dados e guarda. |
| Serviços, viagem e pagamento | Serviço conserva seus estados e condições de repasse. Trecho percorre solicitação, aceite, aproximação, embarque e término, com ramos de cancelamento e verificação. O financeiro distingue valor devido, captura, repasse, estorno, disputa e eventos incertos. Identificadores independentes e restrições idempotentes preservam cada lançamento. |

Para alertas nativos, Android usa FCM HTTP v1 e iOS usa APNs. O dispositivo registra o token quando o motorista aprovado decide receber ofertas e está online. Tokens expiram após oito horas. Para homologação, configurar credenciais do projeto Firebase no build Android, autorizações APNs no perfil assinado e credenciais exclusivas no backend (`RIDE_FCM_CLIENT_EMAIL`, `RIDE_FCM_PROJECT`, `RIDE_FCM_PRIVATE_KEY`, `RIDE_APNS_TEAM`, `RIDE_APNS_KEY_ID`, `RIDE_APNS_PRIVATE_KEY`, `RIDE_APNS_SANDBOX`). O agendador usa o endereço `ride_alerts_url` no Vault e o segredo de cron da implantação. A notificação só convida a abrir o app; o servidor revalida a oferta ao aceitar. A primeira habilitação exige testes em aparelhos físicos com tela bloqueada, revogação de permissão, logout e perda de sinal.

Cada projeto escolhe um ambiente. A instalação inicia no simulador com controles fechados. A rede direta implementa os comandos de cotação, solicitação, consulta, cancelamento e apuração próprios. O contrato `MobilityProvider` de O15 permanece a fronteira proposta para uma futura contingência terceirizada. A lista **Outros aplicativos** (proposta D17, desligada) fica fora dessa fronteira: não chama operador algum, só monta um link no aparelho e registra a escolha; preço ou previsão reais de um operador entrariam por `MobilityProvider`. [O22](operacao/22-central-de-mobilidade.md) Para reverter a exposição, fechar primeiro cotação e despacho; conservar consultas, assistência e liquidação dos casos abertos. Migrações aditivas preservam preços e históricos para clientes anteriores. [Despacho](../supabase/migrations/20261127000102_direct_ride_dispatch.sql) · [Lançamentos por trecho](../supabase/migrations/20261127000301_direct_ride_ledger.sql) · [O16](operacao/16-rede-propria-de-motoristas.md)

O PSP das corridas tem adaptadores e credenciais separados para homologação e produção. A função real depende de habilitação financeira vigente, corredor permitido, cadastro de pagador e carteira do motorista com titularidade confirmada. Um split fixo preserva o repasse combinado em centavos; a tarifa do PSP é custo da plataforma. A integração consulta o líquido previsto, rejeita configuração insuficiente e concilia pelo identificador do PSP. O reconhecimento do valor devido no término da viagem não libera dinheiro. Para ensaiar, usar exclusivamente o ambiente apropriado e as [instruções de homologação](arquitetura/asaas-sandbox-corridas.md). O estudo da tarifa por km usa fonte comercial permitida e separa custo próprio, preço ao passageiro e renda do condutor. [Pix, split e reconciliação no ambiente de produção](arquitetura/asaas-producao-corridas.md)

O condutor declara uma região de partida e os horários do turno. A matriz autorizada de aproximação computa o tempo até embarcar, inclusive na mesma microárea. O despacho protege a janela efetiva com aproximação e verifica o próximo compromisso. O painel ordena a oferta pela janela e pela previsão calculada. Registrar coleta física de GPS só a partir do início da aproximação, com o aceite do motorista e o vínculo ativo; uma reserva agendada sozinha conserva a localização privada.
