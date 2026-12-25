# Observabilidade e medição de funil

Rascunho para revisão de advogado. Não é parecer jurídico.

Este documento descreve o que o WorkEasy mede, o que não mede e por quê, como ativar o relato
de erros e como cada evento de produto se liga aos indicadores (KPIs). Ele é técnico e não
afirma nada sobre validação clínica, certificação ou desempenho em produção: o produto ainda é
um protótipo não implantado e sem usuários reais.

## 1. Princípios

- **Sem rastreadores de terceiros na página.** Não há pixel, script de analytics nem tag de
  publicidade em `index.html`. A medição de funil é própria (tabela `product_events`).
- **Relato de erros próprio, Sentry opcional.** O Sentry só é carregado quando a variável
  `VITE_SENTRY_DSN` está preenchida (o SDK entra por `import()` dinâmico, só nesse caminho).
  Sem ela, os erros vão para o próprio Supabase do WorkEasy, já mascarados (seção 2.1-A).
  Nenhum terceiro recebe os relatos nesse caso.
- **Nenhum dado de conteúdo.** Relatos de erro e eventos de produto não carregam nome, telefone,
  e-mail, documento (CPF/CNPJ), texto livre, corpo de requisição ou resposta.
- **Dados da área da saúde ficam fora.** Pedidos e registros de saúde não entram em nenhum
  evento. O painel e os eventos tratam apenas de identificadores e valores de enum.

## 2. O que é medido

### 2.1 Erros (Sentry, opcional)

Quando ativado, o SDK `@sentry/react` (versão fixada em `apps/web/package.json`) envia:

- exceções não tratadas e rejeições de promessa do navegador;
- exceções capturadas pelo limite de erro da aplicação (`components/ErrorBoundary.tsx`), com o
  nome dos componentes do caminho do erro (`componentStack`);
- nome da versão (`VITE_APP_VERSION`), quando preenchida.

Configuração em `lib/observability.ts`:

- `dataCollection` desligado para usuário, cookies, cabeçalhos, parâmetros de URL, corpos de
  requisição e resposta, variáveis locais das pilhas e conteúdo de IA, GraphQL, MCP e filas;
- `tracesSampleRate: 0` (sem rastreamento de desempenho);
- `replaysSessionSampleRate: 0` e `replaysOnErrorSampleRate: 0` (sem gravação de sessão);
- integração `BrowserSession` desativada para limitar o envio aos eventos de erro, sem
  telemetria automática de sessão do navegador;
- O `beforeSend` mascara e-mails, telefones brasileiros, CPF, CNPJ e credenciais HTTP `Bearer` e
  `Basic` nos textos. Remove a query string e o fragmento das URLs, o usuário e os corpos,
  cookies e cabeçalhos da requisição. Também descarta migalhas de navegação com valores de
  formulário e campos aninhados com chaves que contenham dados pessoais ou correspondam a
  campos de credenciais, inclusive tokens e chaves de API.
- O caminho de cada recorte do OpenFreeMap ou do nosso arquivo de mapa revela a área visualizada mesmo sem parâmetros de consulta. O filtro `scrubText` mascara esse caminho e os parâmetros de corrida `retomar` e `destino`, inclusive em retornos de login codificados. O registro próprio usa o mesmo filtro. O Sentry também descarta os dois campos de corrida em metadados estruturados.

### 2.2 Eventos de produto (`public.product_events`)

Onze eventos, gravados por gatilhos `security definer` nas tabelas de negócio. Cada etapa é
gravada uma vez: na inserção, ou quando o status (ou a flag) passa a valer a etapa. Uma
atualização que mantém o mesmo status não grava nada.

| Evento | Quando é gravado | Quem (`user_id`) | Sobre o que (`subject_id`) | `props` |
|---|---|---|---|---|
| `request_created` | pedido inserido | cliente | pedido | `occupation_slug` |
| `proposal_sent` | proposta inserida com status `sent` | prestador | pedido | (vazio) |
| `booking_requested` | agendamento inserido com status `requested` | cliente | agendamento | `origin`, `occupation_slug` |
| `booking_accepted` | agendamento inserido ou passado a `accepted` | prestador | agendamento | `origin`, `occupation_slug` |
| `payment_received` | pagamento inserido ou passado a `received`/`confirmed` | pagador | agendamento | `method` |
| `provider_submitted` | prestador inserido ou passado a `pending_review` | prestador | prestador | (vazio) |
| `provider_approved` | prestador inserido ou passado a `approved` | prestador | prestador | (vazio) |
| `occupation_approved` | ocupação do prestador aprovada (`approved = true`) | prestador | prestador | `occupation_slug` |
| `pro_trial_started` | assinatura inserida ou passada a `trialing` | prestador | prestador | `plan` |
| `pro_subscribed` | assinatura inserida ou passada a `active` | prestador | prestador | `plan` |
| `review_published` | avaliação inserida ou publicada (`published = true`) | cliente | agendamento | (vazio) |

`props` contém apenas identificadores (slug da ocupação, que é chave do catálogo) e valores de
enum (`origin`, `method`, `plan`). O banco recusa `props` com 512 bytes ou mais e recusa
qualquer evento fora da lista acima.

Dois eventos têm regra além da inserção, decidida para que o funil reflita o que acontece de
fato:

- `pro_subscribed` também é gravado quando a assinatura passa de `pending` ou `trialing` para
  `active`. O fluxo real insere a assinatura como `pending` ou `trialing` e só depois a torna
  `active`, então gravar apenas na inserção nunca registraria uma assinatura paga.
- `payment_received` não é gravado de novo quando o pagamento passa de `confirmed` para
  `received` (o gateway envia os dois avisos).

A coluna `day` é o dia do calendário de São Paulo, calculado a partir de `occurred_at`.

### 2.3 Leitura pelo administrador

- A tabela só tem permissão de leitura para `authenticated`, e a política de linha permite a
  leitura apenas quando `is_admin()` é verdadeiro. Anônimos não leem nem escrevem.
- `public.admin_funnel_daily(p_from, p_to)` devolve a contagem por dia e por evento, no máximo
  para 400 dias por chamada. Só administradores podem executá-la.
- Painel: desde 24/11/2026 o `/admin` mostra "Funil por dia" (`components/admin/DailyFunnel.tsx`,
  `getDailyFunnel` em `services/admin.ts`), com janelas de 7, 14 e 30 dias. Só aparecem os dias e
  as colunas com algum evento. A mesma tela mostra a lista de espera por bairro
  (`admin_waitlist_summary`).

### 2.4 Passos de jornada (`private.journey_events`, plano FD-01)

Mede onde a pessoa desiste dentro de 5 jornadas, sem saber quem ela é. Começa desligada
(`journey_tracking_enabled = false` em `platform_settings`).

| Jornada | Passos (cada um com início e fim) | Onde é chamado |
|---|---|---|
| `pedido` | `jornada`, `enviado`; só nas telas novas: `busca`, `sem_resultado`, `oque`, `onde`, `quando`, `confirmar` | `pages/cliente/Pedido.tsx`, `pages/cliente/PedidoGuiado.tsx`, `components/catalog/SearchFallback.tsx` |
| `contratar` | `novidade`, `horario`, `qr`, `pago`, `confirmado`, `avaliado` (telas novas; alguns só com fim) | `pages/cliente/PedidoDetalhe.tsx`, `components/cliente/{LiveAccept,PixPayNow,FinishAndReview}.tsx` |
| `corrida` | `jornada`, `preco`, `pedida` | `pages/mobilidade/Corridas.tsx`, `services/rides.ts` |
| `entrar` | `jornada`, `codigo_enviado`, `entrou` | `pages/conta/EntrarSimples.tsx`, `pages/conta/EntrarAntiga.tsx` |
| `cadastro` | `jornada`, `enviado` | `pages/pro/Cadastro.tsx` |
| `resposta` | `jornada`, `proposta_enviada` | `pages/pro/Pedidos.tsx` |

- **O que cada linha guarda:** jornada, passo, início ou fim, horário, um código aleatório da
  tentativa (guardado só na aba do navegador, trocado quando a jornada termina), se havia conta,
  versão da tela (`atual` ou `nova`) e superfície (`web`, `pwa`, `android`, `ios`). Sem conta,
  e-mail, endereço, posição, texto digitado ou identificador de aparelho.
- **Entrada:** `public.track_journey_step(...)` (anon e authenticated). Com a chave desligada, não
  grava nada. Valores fora da lista fechada (`private.journey_step_allowed`) são recusados. A
  mesma tentativa, passo e fase gravam uma vez só. Acima de 5.000 eventos por hora, o evento é
  descartado e contado em `private.journey_events_dropped` (o molde `report_client_error`
  descarta em silêncio).
- **Leitura:** `public.admin_journey_funnel(p_from, p_to)`, só administradores; inícios, fins,
  abandonos (início sem fim depois de 30 minutos), tempo mediano e descartados. Aparece no
  `/admin` como "Onde as pessoas param" (`components/admin/JourneyFunnel.tsx`), no mesmo período
  do funil por dia.
- **Retenção:** 90 dias, apagados por `private.purge_journey_events()` todo dia às 03h27 (UTC).
- **Cliente:** `lib/journey.ts` (`trackStep`). Nunca bloqueia a tela e nunca lança erro.
- **Ligar:** por enquanto, por SQL de administrador (`admin_set_setting('journey_tracking_enabled',
  true)`); a chave entra na tela "O que está ligado" no pacote FD-12. Antes de ligar em produção,
  o parágrafo novo da política de privacidade (edição 2026-12-21) precisa estar publicado.

### 2.5 Buscas sem resultado (`private.search_misses`, plano SC-14)

Palavras que a busca não entendeu, somadas por dia, para aumentar a lista de termos. Sem conta, hora ou código de
tentativa. O aparelho e o banco retiram números, cortam em 60 caracteres e recusam e-mail. `admin_search_misses`
mostra só o termo repetido 3 vezes ou mais. Apagadas em 90 dias. Começa desligada (`search_miss_log_enabled`) e só
liga depois da revisão de privacidade.

## 3. O que não é medido e por quê

- **Nada de identificação por publicidade.** Não há identificador de dispositivo, cookie de
  terceiro, pixel nem perfil de publicidade. Os eventos não servem para perfilar pessoas.
- **Nenhuma gravação de sessão ou de tela.** Gravar a tela expõe o que a pessoa digita e os
  dados de saúde que aparecem na página.
- **Nenhum texto livre, com uma exceção desligada (2.5).** Descrições de pedidos, mensagens de propostas, avaliações e notas
  nunca entram em `props` nem no relato de erros. Quando a mensagem de um erro traz dados
  pessoais, o `beforeSend` os mascara, mas o texto original não sai do navegador.
- **Nenhum tempo de tela, rolagem ou clique.** Não há necessidade operacional comprovada, e
  esses dados revelam comportamento individual.
- **Nenhuma medição de conversão de publicidade.** O produto não compra tráfego pago nesta fase.
- **Nenhum evento de navegação.** O funil de produto começa no pedido e termina na avaliação. O
  passo de entrar é medido só como passo de jornada (2.4), sem identificar a conta.

### 2.1-A Erros sem Sentry (registro próprio no Supabase)

Decisão de 13/12/2026 (GUI-118): sem conta Sentry, o app guarda os erros no próprio banco.
Quando `VITE_SENTRY_DSN` está vazio e o Supabase está configurado, `index.tsx` liga
`lib/errorReports.ts`:

- envia exceções não tratadas, rejeições de promessa e os erros do `ErrorBoundary` para a
  função `public.report_client_error` (migração `20261213120000_ops_watch.sql`);
- cada relato leva só a versão, o caminho da página sem query nem fragmento, e o nome, a
  mensagem e a pilha do erro, todos passados por `scrubText` (o mesmo mascaramento do Sentry).
  Não leva usuário, sessão, cookies, cabeçalhos, IP nem conteúdo de formulário;
- uma página envia no máximo 5 relatos e nunca o mesmo erro duas vezes; erros opacos de outras
  origens ("Script error.") são ignorados;
- o banco mascara de novo (e-mail e sequências longas de números), corta cada campo e guarda no
  máximo 300 relatos por hora no total, em `private.client_errors`, que nenhuma chave pública lê;
- os relatos são apagados após 30 dias por `private.ops_watch()`, que também avisa os
  administradores por e-mail quando há 20 ou mais erros numa hora
  (`docs/operacao/13-alertas-e-monitor.md`).

Para ler os erros (administrador, em leitura):

```sql
select occurred_at, release, path, name, message from private.client_errors order by id desc limit 20;
```

Para o pacote jurídico: este registro fica no Supabase, fornecedor já listado na política de
privacidade, e não leva dado que identifique a pessoa. Cabe ao advogado decidir se a política
menciona o relato de erros próprio ao lado do Sentry (Q16).

## 4. Base legal e retenção

`[incerto]` Esta seção descreve a intenção do desenho. Os artigos da Lei nº 13.709/2018 (LGPD)
não foram conferidos no texto oficial: a consulta ao planalto.gov.br foi bloqueada na sessão em
que este documento foi escrito. Antes de depender desta seção, o advogado deve confirmar o
enquadramento, inclusive a hipótese de legítimo interesse para métricas operacionais e a
necessidade de aviso de privacidade específico.

Intenção do desenho:

- **Finalidade:** medir a operação (quantos pedidos viram propostas, agendamentos, pagamentos e
  avaliações) e detectar falhas do produto. Não há finalidade publicitária.
- **Hipótese:** legítimo interesse do controlador para métricas operacionais agregadas, sem
  perfil de publicidade. `[incerto]` quanto ao enquadramento legal exato.
- **Necessidade:** só identificadores e enums; nenhum dado pessoal em `props`; nenhum conteúdo
  de formulário.
- **Retenção:** eventos são apagados após 400 dias por um job do `pg_cron` (`product-events-retention`,
  todo dia às 03:17 UTC). Quando a conta é excluída, `user_id` vira nulo; `subject_id` é um
  identificador sem vínculo direto com o titular.
- **Dados de saúde:** nenhum evento ou relato de erro deve conter dado de saúde. Esta regra é
  verificada pelo teste de `props` no pgTAP (`supabase/tests/database/40_product_events.test.sql`)
  e pelos testes de mascaramento em `test/observability/`.
- **Titular:** o titular pode pedir acesso e eliminação pelos canais já previstos no produto.
  `[incerto]` Se os eventos precisam entrar na exportação LGPD da conta (`lgpd-export`) é uma
  decisão a tomar; hoje não entram.

## 5. Como ativar o relato de erros

1. Crie um projeto no Sentry na região escolhida pelo responsável (União Europeia ou Estados
   Unidos). A escolha é do dono do produto.
2. Copie o DSN do projeto.
3. Defina no ambiente de build (não no repositório):
   - `VITE_SENTRY_DSN` com o DSN;
   - `VITE_APP_VERSION` com o identificador da versão (por exemplo, o hash do commit), opcional.
4. Gere um novo build. As variáveis `VITE_*` são embutidas no JavaScript público, por isso o DSN
   é visível para quem abre o site. Ele não é segredo, mas também não deve ser versionado.
5. Verifique, em um ambiente de teste, que um erro provocado aparece no projeto e que o evento
   não contém e-mail, telefone ou URL com query string.

A política de conteúdo já libera os hosts de ingestão do Sentry da UE
(`*.ingest.de.sentry.io`) e dos EUA (`*.ingest.sentry.io` e `*.ingest.us.sentry.io`), no site
(`public/_headers`) e no desktop (`src-tauri/tauri.conf.json`). Outra região exige acrescentar
o host nas duas políticas e em `SENTRY_INGEST` de `scripts/check-headers.mjs`. Sem essa
alteração, o navegador bloqueia o envio em silêncio.

Sem `VITE_SENTRY_DSN`, nenhuma chamada ao Sentry e nenhum carregamento do SDK: os erros vão
para o registro próprio da seção 2.1-A.

## 6. Mapa dos eventos para os KPIs

As definições oficiais dos KPIs operacionais (`E`, `G1`–`G3`, `P1`–`P4`, `C1`) estão em `docs/operacao/08-metricas-e-portoes.md`, calculadas sobre as tabelas transacionais do banco. A tabela abaixo mapeia os eventos de funil (`admin_funnel_daily`) para apoio a esses indicadores:

| Indicador (08-metricas-e-portoes.md) | Eventos de funil usados | Como interpretar |
|---|---|---|
| Demanda: pedidos por dia | `request_created` | contagem por `day` |
| `G3` Liquidez (pedidos com proposta) | `request_created`, `proposal_sent` | propostas por pedido; `G3` oficial mede % com proposta em 2 h |
| Agendamentos solicitados e aceitos | `booking_requested`, `booking_accepted` | aceitos ÷ solicitados, por `origin` |
| `E` / `G2` Pagamentos recebidos | `payment_received` | contagem por dia e método; `E` e `G2` exigem atendimento concluído/liberado |
| `P1` Parcela paga no app (`platform`) | `booking_accepted`, `payment_received` | pagos no app ÷ concluídos (somente `origin = platform`) |
| Avaliações publicadas | `review_published` | avaliações ÷ agendamentos aceitos |
| Entrada de prestadores | `provider_submitted`, `provider_approved` | aprovados ÷ enviados |
| Ocupações habilitadas | `occupation_approved` | ocupações aprovadas por dia |
| Início do Pro (`trialing`) | `pro_trial_started` | contagem por dia |
| `P2` Conversão do teste do Pro | `pro_trial_started`, `pro_subscribed` | `P2` oficial: `active ÷ (active + past_due)` ao fim do teste |
| `P4` Pagantes sobre aprovados | `provider_approved`, `pro_subscribed` | `subscriptions.status = 'active' ÷ providers.status = 'approved'` |

Os cálculos de funil são feitos com `admin_funnel_daily` e complementam os portões de `08-metricas-e-portoes.md`. Nenhum número é publicado como resultado 
até que existam dados reais; o produto não foi implantado.

## 7. Limites conhecidos

- O `day` é calculado por uma função marcada como `immutable` para permitir coluna gerada. O
  fuso de São Paulo não tem horário de verão desde 2019; se a regra mudar, a coluna deve ser
  recalculada por migração nova.
- A inscrição de um gatilho usa `security definer` com `search_path` vazio. Um erro de gravação
  em um desses gatilhos aborta a operação de negócio que o disparou. A tabela aceita apenas
  valores pequenos e válidos, então isso é raro, mas não é zero.
- Relatos de erro enviados antes do carregamento assíncrono do SDK não são reenviados.
- Os testes do banco (pgTAP) e a migração não foram executados nesta sessão de trabalho; ver o
  relatório da entrega.
