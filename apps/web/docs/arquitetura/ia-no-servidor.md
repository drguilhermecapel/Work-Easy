# IA no servidor · Pedido, orçamento e resumo semanal do Cuidado

Contratos existentes para assistência opcional **somente no servidor**. O detalhamento abaixo trata de orçamento e Cuidado. [Contrato de pedido](../ARQUITETURA.md#edge-functions) · [Backlog e evolução em O20](../operacao/20-roadmap-ia.md)

| Função | Quem usa | O que faz | Onde aparece |
|---|---|---|---|
| `request-assist` | cliente autenticado | sugere categoria, urgência e resumo a partir de texto | integração com `/pedido` planejada em IA-01 |
| `quote-assist` | prestador | propõe itens de orçamento e um texto de abertura a partir da descrição do trabalho | botão "Sugerir itens com IA" em `/pro/orcamentos` |
| `care-summary` | família (linha de cuidado) | resume, em linguagem simples e **sem conteúdo clínico**, os relatórios dos plantões dos últimos 7 dias de uma casa | botão "Resumo da semana" em `/cuidado/relatorios` |

Ambas seguem o padrão de `request-assist` (assistente de pedidos, `docs/ARQUITETURA.md`, "Assistente"):
`handler.ts` com dependências injetadas, `index.ts` que monta as dependências reais, saída estruturada,
tratamento de recusa e de resposta incompleta, 503 sem `ANTHROPIC_API_KEY`, cota por usuário em janela deslizante de 60 minutos
consumida de forma atômica **antes** de chamar o modelo, CORS pelo `route` de `_shared/http.ts`, com as origens de `corsOf` (`_shared/handler-kit.ts`) e registro de auditoria sem o texto.

Os deploys de 25/11 e 29/11 incluíram as três funções. Em 29/11 o workflow registrou a revisão `ba00105`. A configuração efetiva e a disponibilidade autenticada por função aguardam validação. A evidência automatizada usa o fornecedor simulado, incluindo o ensaio Edge de orçamento. [O14](../operacao/14-entrega-multiplataforma.md#linha-de-base-de-29112026) · [Estado por dimensão em O20](../operacao/20-roadmap-ia.md#estado-inicial-por-dimensão)

Na revisão de 29/11/2026, os três pontos de entrada usam `claude-haiku-5-5` via Messages API. A requisição tem pensamento desativado, esforço baixo, esquema JSON e nenhuma ferramenta. O limite do modelo é 700 tokens para pedido, 1.200 para orçamento e 1.500 para Cuidado. Pedido e orçamento aceitam até 2.000 caracteres de descrição. O SDK tem timeout de 30 s e uma repetição. A janela de cota atual é compartilhada. Medir tentativas do fornecedor além das admissões locais faz parte de IA-00. A Anthropic lista Haiku 5.5 como ativo e publica tarifas por faixa de entrada. A assinatura e o comportamento em execução ficam para o teste real autorizado. [Ciclo de vida](https://platform.claude.com/docs/en/about-claude/model-deprecations) · [Saída estruturada](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) · [Tarifas no O09](../operacao/09-modelo-financeiro.md#cenários-de-ia)

## 1. Princípios

1. **Só no servidor, só opcional.** A chave não existe no app. Sem `ANTHROPIC_API_KEY` as funções respondem
   503 e as telas mostram que a IA não está ativada; todo o resto do app funciona igual.
2. **Nada é salvo nem enviado por conta própria.** O orçamento sugerido só preenche o formulário, que o
   prestador edita e salva como sempre. O resumo é mostrado e descartado. As funções não escrevem em tabela
   de negócio; a única escrita é a linha de auditoria e o contador da cota.
3. **O texto das pessoas é dado, nunca instrução.** Vai ao modelo dentro de blocos delimitados, com `<` e `>`
   trocados por `‹` e `›` para que o texto não consiga fechar o bloco. As instruções ficam no `system` e
   nunca contêm dados.
4. **O modelo não tem ferramentas e responde um esquema JSON.** A requisição (`messageParams`,
   `_shared/ai-model.ts`) não leva `tools` nem `tool_choice`; o formato aceito é só `output_config.format`
   (JSON Schema). Pensamento desligado, esforço baixo.
5. **A saída é validada de novo no servidor.** Esquema, limites, listas fechadas (unidades, referências de
   preço), e recusa de qualquer texto com link, marcação, contato, frase que mande o modelo ou o leitor fazer
   algo fora do escopo, vocabulário clínico ou de urgência (resumo) e nomes conhecidos (resumo).
   Se algo falha, a resposta inteira é descartada (502) e a pessoa faz à mão.
6. **Preço nunca é inventado.** O modelo só aponta (`price_ref`) para um preço de referência que o próprio
   prestador mandou; o servidor preenche o valor. Sem referência, o preço volta `null`.
7. **Não clínico, sempre.** O resumo não diagnostica, não interpreta saúde, não opina sobre remédio, dose ou
   tratamento e não julga gravidade nem urgência. Relatório com palavra da lista de saúde não é enviado ao modelo. A orientação de
   saúde (ligar 192, SAMU, ou procurar um médico) é um texto fixo escrito pelo servidor, não pelo modelo.

## 2. `quote-assist`

### Requisição

`POST /functions/v1/quote-assist` com o JWT do usuário (`Authorization: Bearer ...`).

```json
{
  "description": "Pintar sala e corredor, uns 40 m² de parede, duas demãos, material incluso",
  "occupation_slug": "pintor",
  "reference_prices": [
    { "label": "Pintura de parede", "unit_price_cents": 3500, "unit": "m2" }
  ]
}
```

| Campo | Regra |
|---|---|
| `description` | obrigatório, texto de 10 a 2000 caracteres (sem espaços nas pontas) |
| `occupation_slug` | opcional; identificador `^[a-z0-9][a-z0-9-]{0,99}$` que exista em `occupations`; senão 400 (`occupation_slug: ocupação desconhecida`). Dá ao modelo o nome da ocupação e restringe as unidades às de `occupation_policies.price_units` (mais `unidade`) |
| `reference_prices` | opcional; até 20 itens `{ label, unit_price_cents, unit? }`: `label` de 1 a 80 caracteres, `unit_price_cents` inteiro de 0 a 10 000 000 (R$ 100.000,00), `unit` uma das unidades abaixo |

Unidades: `unidade` (peças e materiais) e as do catálogo (`price_unit`): `hora`, `dia`, `servico`, `m2`, `sessao`,
`plantao`, `mes`, `projeto`, `km`, `pacote`, `pagina`, `palavra`, `aula`, `evento`, `visita`.

### Resposta 200

```json
{
  "ok": true,
  "data": {
    "intro": "Olá! Segue a proposta para a pintura da sala e do corredor.",
    "items": [
      { "description": "Pintura de parede, duas demãos", "quantity": 40, "unit": "m2", "unit_price_cents": 3500 },
      { "description": "Tinta e material", "quantity": 1, "unit": "unidade", "unit_price_cents": null }
    ],
    "ai_generated": true,
    "notice": "Sugestão feita por inteligência artificial. Confira ..."
  }
}
```

Limites de cada item. O banco (`private.compute_quote_total` / `quote_items_invalid`, em `20261110100005_quote_limits.sql` e `20261231121001_requests_quotes_and_calls.sql`) aceita até 200 itens, cada um só com descrição de até 500 caracteres, quantidade maior que zero, sem teto e com até 3 casas decimais, e preço unitário; o servidor é mais estrito:

- de 1 a 20 itens (a tabela aceita até 200; um rascunho não precisa de mais);
- `description`: texto de 2 a 160 caracteres, sem link, marcação, contato, frase de instrução nem valor em reais;
- `quantity`: número maior que zero, até 100 000, arredondado a 3 casas (o formulário aceita até 3);
- `unit`: da lista permitida (a da ocupação, quando informada);
- `unit_price_cents`: **somente** o preço de uma referência enviada (a unidade da referência prevalece sobre a que o
  modelo escolheu) ou `null`. O banco exige preço em todo item (`quote_items_invalid`), então o formulário deixa o
  campo vazio e o prestador precisa preenchê-lo antes de salvar;
- a soma dos itens com preço (`round(quantidade x preço)`, meio para cima, como o banco) não passa de 2 147 483 647 centavos
  (`quotes.total_cents` é `int`);
- `intro`: até 500 caracteres, sem valores, links ou contatos.

### Erros

Envelope `{ "ok": false, "error": { "code", "message", "details?" } }`.

| Status | `code` | Quando |
|---|---|---|
| 400 | `invalid_input` | corpo fora das regras acima (a lista de campos vem em `details`) |
| 400 | `invalid_json` | corpo que não é JSON |
| 401 | `unauthorized` | sem sessão válida |
| 405 | `method_not_allowed` | método diferente de POST (OPTIONS responde 204 com CORS) |
| 422 | `assist_declined` | o modelo recusou (`stop_reason: refusal`) |
| 429 | `assist_rate_limited` | a cota dos últimos 60 minutos acabou (ou `ASSIST_HOURLY_LIMIT=0`) |
| 502 | `assist_unavailable` | resposta cortada (`max_tokens`), sem texto, ou saída inválida pelas regras acima, ou falha da API |
| 503 | `assist_not_configured` | sem `ANTHROPIC_API_KEY`, ou chave recusada pela API |
| 503 | `assist_busy` | limite de taxa da API |
| 504 | `assist_timeout` | a API não respondeu a tempo (30 s, uma nova tentativa) |
| 500 | `internal` | erro inesperado (inclui falha do banco ao consumir a cota: o modelo não é chamado) |

A ordem das verificações é: sessão (401), chave (503), corpo (400), ocupação (400), **cota (429)**, modelo. Nada
disso consome cota antes da etapa da cota.

## 3. `care-summary`

### Requisição

`POST /functions/v1/care-summary` com o JWT do usuário.

```json
{ "household_id": "7d3f0c52-6b0b-4a64-9d5e-0c8f6c6a1a10" }
```

A casa tem de ser **do próprio usuário** (`households.owner_id = auth.uid()`). Casa que não existe, casa de outra
pessoa e casa que um administrador enxerga pelo RLS recebem a mesma resposta: **403 `not_allowed`**, sem ler nenhum
relatório e sem consumir cota.

### O que o servidor lê (RLS vale em tudo)

Todas as leituras usam o cliente com o JWT do chamador (`authenticate()` em `_runtime/supabase.ts`), nunca a chave de serviço:

- `households` (id, dono) para a conferência de propriedade;
- `shifts` da casa, em `checked_in`, `completed` ou `no_show`, cujo período **se sobrepõe** aos últimos 7 dias
  (`period=ov.[agora-7d,agora)`), no máximo 100 linhas lidas; o resumo usa os 21 mais recentes e até 60 000
  caracteres de texto (o que sobra é contado em `reports_truncated`);
- `daily_reports` desses plantões (`meals`, `activities`, `mood`, `notes`);
- `care_recipients` da casa (**só** o primeiro nome, para trocá-lo no texto);
- `providers.display_name` e `profiles.full_name` dos cuidadores dos plantões e `profiles.full_name` do próprio usuário
  (só para trocar esses nomes no texto; o que o RLS não mostrar a esta família não pode ser trocado).

### Resposta 200

```json
{
  "ok": true,
  "data": {
    "period": { "from": "2026-10-16", "to": "2026-10-23" },
    "shifts": 4,
    "reports_used": 3,
    "reports_omitted": 1,
    "reports_missing": 0,
    "reports_truncated": 0,
    "source_reports": [
      { "shift_id": "54bb2dac-47e0-4c98-b563-6a96159bcc01", "date": "2026-10-22" },
      { "shift_id": "54bb2dac-47e0-4c98-b563-6a96159bcc02", "date": "2026-10-21" },
      { "shift_id": "54bb2dac-47e0-4c98-b563-6a96159bcc03", "date": "2026-10-19" }
    ],
    "summary": {
      "overview": "Houve 3 plantões com relatório e a rotina seguiu tranquila.",
      "activities": ["A pessoa cuidada passeou no jardim com o cuidador."],
      "routine": ["Almoço com arroz e frango.", "O humor foi descrito como animado."],
      "follow_up": ["Perguntar ao cuidador se a pessoa cuidada gostou da novela."],
      "references": { "overview": [1, 2, 3], "activities": [[1]], "routine": [[1], [2]], "follow_up": [[3]] }
    },
    "mentions_health": true,
    "notice": "Resumo automático feito por inteligência artificial ...",
    "health_notice": "Há relatórios que citam saúde ou bem-estar. O WorkEasy não interpreta saúde. Para qualquer preocupação, ligue 192 (SAMU) ou procure um médico.",
    "ai_generated": true
  }
}
```

- `summary` é `null` (e **nenhuma chamada ao modelo, cota ou linha de auditoria** é feita) quando não há texto a resumir: sem plantões
  iniciados, sem relatórios enviados ou todos os relatórios citam saúde.
- `source_reports` lista os plantões cujos relatórios forneceram texto para o resumo. A lista vem do servidor, contém o UUID do plantão e a data local, e fica vazia quando o resumo é nulo. Os UUIDs ficam fora da entrada do modelo e da auditoria. A tela usa o detalhe autorizado do plantão para abrir o relatório original. O cliente aceita respostas de revisões anteriores sem esse campo.
- `summary.references` aponta para `source_reports` a partir de 1. Cada trecho pode referenciar de um a três relatórios incluídos. O servidor verifica se os números existem e correspondem à posição dos itens. O cliente aceita respostas anteriores sem referências por trecho. A existência da referência permite conferir o original e a fidelidade do texto exige revisão do conteúdo.
- Antes de entregar o resumo, o servidor relê as fontes com o JWT do chamador. Se um relatório perder acesso, for removido ou mudar de texto durante a geração, a resposta é descartada com HTTP 409 `assist_sources_changed` e a tela orienta consultar os relatórios disponíveis.
- `reports_omitted`: relatórios que **não foram enviados ao modelo** porque contêm vocabulário de saúde (`HEALTH_TERMS`
  em `_shared/care-summary.ts`). Aparecem como "(relatório não incluído neste resumo)" e a família lê o original na tela.
- `mentions_health` é verdadeiro se o modelo marcou o campo **ou** se algum relatório foi omitido; o modelo não consegue
  desligar o aviso. Com ele, `health_notice` traz a orientação fixa de 192/SAMU ou médico.
- Limites do texto: `overview` até 500 caracteres; `activities` até 6, `routine` até 5, `follow_up` até 5 itens de até 300
  caracteres (excesso é cortado, item vazio é descartado, item fora das regras invalida tudo).

### Erros

Os mesmos de `quote-assist` (o `message` fala de relatórios em vez de itens), mais:

| Status | `code` | Quando |
|---|---|---|
| 400 | `invalid_input` | `household_id` ausente ou que não é UUID |
| 403 | `not_allowed` | a casa não é do usuário (inclui administrador e casa inexistente) |

Ordem: sessão (401), chave (503), corpo (400), propriedade (403), leitura da semana, **cota (429)**, modelo.

## 4. Dados enviados ao modelo

O provedor é a Anthropic, pela API. Modelo: constante `MODEL` de cada `index.ts` (hoje `claude-haiku-5-5`, o
mesmo de `request-assist`; trocar exige novo deploy). Nada é enviado por quem não esteja autenticado.

### `quote-assist`

| Enviado | Não enviado |
|---|---|
| a descrição digitada no painel, limpa de caracteres invisíveis, com links, e-mails, CPF/CNPJ e telefones trocados por marcadores | título, cliente, telefone, observações e itens do formulário |
| o nome da ocupação (do catálogo) e a lista de unidades permitidas | identificador, nome, e-mail ou telefone do prestador |
| o **rótulo** dos preços de referência marcados | os **valores** dos preços de referência (o servidor os aplica depois) |

### `care-summary`

| Enviado | Não enviado |
|---|---|
| intervalo de datas, contagens, e por plantão: dia da semana e data, horário, situação (concluído, em andamento, cuidador não compareceu) | nome da casa, bairro, observações da casa, ano de nascimento, preferências, contato de emergência |
| os campos do relatório (refeições, atividades, humor, observações) com nomes trocados por `[PESSOA_CUIDADA]`, `[CUIDADOR]`, `[FAMILIAR]` e contatos por marcadores | horários e coordenadas de entrada e saída, valores do plantão, identificadores, e-mails, telefones |
| marcador de quem é a pessoa cuidada e quem é o cuidador de cada plantão | relatório que cita saúde (omitido por inteiro) |

Os marcadores que o modelo repetir na resposta viram "a pessoa cuidada", "o cuidador" e "um familiar"; **nenhum nome é
devolvido ao texto**. Se a resposta contiver um nome conhecido, é descartada.

## 5. Endurecimento contra injeção de prompt

| Medida | Onde | Teste |
|---|---|---|
| texto de pessoas só em blocos delimitados; `<` e `>` neutralizados; instruções fora dos dados | `dataBlock`, `neutralizeDelimiters`, prompts | `quote-assist.test.ts`, `care-summary-assist.test.ts` ("is data, not instructions") |
| caracteres invisíveis, de controle, bidirecionais e "tag" removidos | `cleanUserText` | `ai-assist-guard.test.ts` |
| contatos trocados por marcadores antes do envio | `scrubContacts` | idem |
| sem `tools`, sem `tool_choice`; esquema JSON como único formato | `messageParams` | `ai-assist-guard.test.ts` ("sends no tools") e os testes de handler (a requisição só tem `system`, `user`, `schema`) |
| saída recusada se tiver link, marcação, contato ou frase de instrução (pt-BR e inglês) | `unsafeReason`, `findInstruction` | tabelas de casos nos três arquivos de teste |
| preço só por referência (`price_ref` é enum dos ids enviados); resposta com id inexistente é recusada | `quoteSchema`, `parseQuoteOutput` | `quote-assist.test.ts` |
| vocabulário clínico e de urgência e nomes conhecidos recusados na saída; aviso de saúde não depende do modelo | `HEALTH_TERMS`, `nameMatcher`, `mentions_health` | `care-summary-assist.test.ts` |
| custo das verificações limitado (sem regex quadrática) | repetições limitadas em `ai-guard.ts` | `ai-assist-guard.test.ts` ("cost of the checks") |
| sinal de texto suspeito vai para a auditoria (`suspicious_input`), sem o texto | handlers | testes de auditoria |

Texto suspeito **não é bloqueado na entrada** (um prestador pode escrever "ignore" sem querer mal); ele é tratado como dado
e o que o modelo devolver passa pelas verificações acima.

## 6. Cota de 60 minutos

As três funções de IA (`request-assist`, `quote-assist`, `care-summary`) chamam a mesma `take_assist_quota(p_user, p_limit)`
(migração `20261118500001_assist_quota_sliding_window.sql`): **um registro por chamada concedida, por usuário, nos últimos 60 minutos** (janela deslizante, não a hora cheia em UTC), compartilhado, com o mesmo limite
`ASSIST_HOURLY_LIMIT` (padrão 10; 0 desliga as três). Quem usa duas funções na mesma janela de 60 minutos divide as chamadas. Separar
por função demanda evolução do registro `assist_usage_events`, planejada em IA-00. A cota só é consumida quando o modelo
vai de fato ser chamado.

## 7. Variáveis de ambiente

Nenhuma variável nova. As funções usam as já descritas em `docs/ARQUITETURA.md`:

| Variável | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | chave da API; ausente = 503 `assist_not_configured`. Nunca em `VITE_*` nem no app |
| `ASSIST_HOURLY_LIMIT` | chamadas de IA por usuário em qualquer janela de 60 minutos, somando as três funções (padrão 10; 0 desliga) |
| `SITE_URL`, `ALLOW_DEV_ORIGINS` | origens permitidas pelo CORS |
| `SUPABASE_URL`, `SUPABASE_*_KEY` | injetadas pelo Supabase; a chave de serviço só consome a cota e grava a auditoria |

`supabase/config.toml` lista só `asaas-webhook`, `notify-dispatch` e `background-check-purge`, todas com `verify_jwt = false`; `quote-assist` e `care-summary` não estão lá, por isso também não foram listadas. Deploy: `supabase functions deploy quote-assist care-summary`
(com JWT; não usam `--no-verify-jwt`).

## 8. Auditoria

Cada chamada que chegou ao modelo grava uma linha por `log_event` (service role, `data.via = 'service'`,
`data.requested_by` = usuário). Nunca vão o texto digitado, os relatórios, os nomes nem a resposta.

| Função | `action` | `entity` / `entity_id` | `data` |
|---|---|---|---|
| `quote-assist` | `ai.quote_assist` | `profiles` / id do usuário | `outcome`, `model`, `description_chars`, `occupation_slug`, `reference_prices`, `suspicious_input`, `items` |
| `care-summary` | `ai.care_summary` | `households` / id da casa | `outcome`, `model`, `window_days`, `input_chars`, `suspicious_input`, `shifts`, `reports_used`, `reports_omitted`, `reports_missing`, `reports_truncated`, `mentions_health` |

`outcome`: `ok`, `refusal` (com `category`), `incomplete`, `invalid_output`, `error`. Chamadas recusadas antes do modelo (401,
403, 400, 429) não geram linha. Falha ao gravar a auditoria é registrada no log e **não** derruba a resposta.

## 9. Telas

- **Orçamentos** (`components/pro/QuoteAssist.tsx`, `services/aiAssist.ts`): o botão "Sugerir itens com IA" abre um painel
  com o aviso de que o texto é processado por um serviço de IA de terceiros, o campo de descrição e, opcionalmente, os
  serviços ativos do prestador que têm preço, como preços de referência (desmarcados; faixa de preço usa o menor valor). "Gerar sugestão"
  preenche o formulário: itens novos entram depois dos que já existiam (o item vazio inicial sai), a unidade vai entre
  parênteses na descrição ("Pintura de parede (por m²)"), preço sem referência fica em branco, e o texto de abertura entra à frente das
  observações (uma vez só). Nada é salvo.
- **Relatórios do Cuidado** (`components/cuidado/WeekSummary.tsx`): cartão "Resumo da semana com IA" acima da lista, com o
  aviso do que é e do que não é enviado, um botão por casa quando há várias, o resumo com as contagens (relatórios usados, sem
  relatório, não enviados por citarem saúde) e os avisos do servidor. Aparece só se já houver plantão iniciado.
- Mensagens de erro em `services/aiAssist.ts` (por código do servidor, com "monte os itens manualmente" ou "leia os relatórios abaixo").
  `lib/errors.ts` não mudou: nenhum código novo foi criado.

## 10. Como verificar

```bash
# funções (Deno)
deno check --config supabase/functions/deno.json supabase/functions/*/index.ts
deno lint --config supabase/functions/deno.json supabase/functions

# testes
npx vitest run test/functions/quote-assist.test.ts test/functions/care-summary-assist.test.ts test/functions/ai-assist-guard.test.ts
npx vitest run test/pro/orcamentos-assist.test.tsx test/cuidado/resumo-assist.test.tsx
npx vitest run test/claims-guard.test.ts

# chamada à mão (stack local; $JWT é o token de um usuário logado, $ANON a chave publicável)
BASE=http://127.0.0.1:54321/functions/v1
H=(-H "Authorization: Bearer $JWT" -H "apikey: $ANON" -H 'Content-Type: application/json')
curl "${H[@]}" -d '{"description":"Pintar sala e corredor, uns 40 m² de parede, duas demãos","occupation_slug":"pintor"}' $BASE/quote-assist
curl "${H[@]}" -d '{"household_id":"<uuid de uma casa sua>"}' $BASE/care-summary
```

## 11. O que não foi testado nem conferido

- **Nenhuma chamada à API real.** Prompts, esquemas e o comportamento do Haiku 5.5 (qualidade do texto, recusas, taxa de
  respostas descartadas pelas verificações) não foram medidos. As verificações podem descartar respostas boas
  (falso positivo custa uma tentativa e uma unidade da cota); é preciso olhar a taxa de `invalid_output` na auditoria
  nas primeiras semanas e afinar `HEALTH_TERMS` e `INSTRUCTION_PATTERNS`.
- **Troca de nomes é heurística.** Pega os nomes cadastrados (completos e cada palavra, com ou sem acento, em qualquer caixa).
  Apelidos, diminutivos, erros de digitação, nomes de terceiros e nomes de cuidador que o RLS não mostre à família seguem no texto.
  Telefones, e-mails, CPF/CNPJ e links também são trocados por padrões, não por reconhecimento perfeito.
  Palavras comuns que façam parte de um nome (um cuidador cadastrado como "Cuidar Bem") também são trocadas no texto: a troca prefere esconder a mais a deixar um nome passar. Na resposta do modelo essas palavras do próprio vocabulário (cuidador, pessoa, casa, família...) não contam como nome vazado; qualquer outro nome conhecido invalida a resposta.
- **Lista de saúde é do português** e propositalmente ampla ("dor", "queda", "consulta", "médico"...): um relatório inofensivo
  pode ser omitido do resumo (a família ainda o lê na tela). O front já barra essas palavras na escrita (`findHealthTerm`); aqui é a segunda camada.
- **A consulta por sobreposição de período** (`period=ov.[...)`) foi aceita pelo PostgREST local (200, e erro 22P02 para um valor
  malformado), mas a tabela `shifts` estava vazia: o casamento com linhas reais e o RLS de cuidador/perfil (nomes legíveis para a
  família) não foram exercitados de ponta a ponta. Os testes de handler usam leituras simuladas.
- **A cota é única para as três funções** (seção 6) e a janela é deslizante, de 60 minutos, não a hora cheia em UTC.
- **Sem cache e sem histórico:** cada clique é uma chamada nova (e uma unidade de cota); o resumo não é guardado.
- **Custo:** por preço de tabela do Haiku 5.5 (US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída, até 100 mil tokens de
  prompt, conforme a documentação da API em 2026-10-06), cada chamada custa uma fração de centavo; é estimativa, não medida. Confira o preço vigente.

## 12. Antes de ligar em produção

Rascunho para revisão de advogado. Não é parecer jurídico. Nenhuma norma foi consultada para esta lista; são perguntas, não conclusões.

1. Conferir [política publicada no repositório](../../content/legal/privacidade.md), registro das operações, base legal e transferência internacional com Privacidade/Jurídico. Minimizar e revisar o que segue para o fornecedor. Filtros de contatos e nomes são heurísticos. No Cuidado, o envio de conteúdo real depende de revisão própria.
2. Na consulta oficial de 29/11/2026, a Anthropic informava expurgo padrão de entradas e saídas da API em até 30 dias, com exceções para serviços como Files API, acordo específico, aplicação da política de uso e dever legal. Informava também que o conteúdo comercial fica fora do treinamento por padrão, com exceções para autorização ou envio explícito de feedback. Confirmar contrato, região, retenção efetiva, exclusão e uso de dados da conta antes da ativação. [Retenção](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) · [Uso para treinamento](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) · [Termos comerciais](https://www.anthropic.com/legal/commercial-terms)
3. O primeiro uso de orçamento e resumo registra a escolha `ai_assist` e sua versão em `components/AiConsent.tsx`. A retirada ocorre em Minha conta. As funções exigem concessão vigente antes de cota e chamada (DD62/DD88). A integração do pedido deve reaproveitar esse controle. Aplicar isolamento por conta/domicílio, menor acesso e o expurgo definido na política. Eventos brutos de uso dos assistentes têm prazo de um dia na política atual. Validar agregação e eventual necessidade de revisão da política antes de ampliar retenção.
4. Rodar a homologação autorizada com dados sintéticos ou autorizados, prestador, cliente e família conforme o fluxo. Conferir versão, acesso, consumo e continuidade manual. Registrar evidência conforme [IA-00 e IA-08](../operacao/20-roadmap-ia.md) e aplicar os [portões do piloto](../operacao/08-metricas-e-portoes.md#piloto-de-ia).

## 13. Controles de pedido e orçamento na fase A

O pedido conserva o texto redigido pelo usuário como fonte. O resumo aplicado deve ser um trecho da entrada sanitizada. O servidor rejeita um resumo que não corresponda a um trecho literal e oferece a continuidade manual. O campo estruturado `clarification` admite quantidade, material, parte do imóvel ou objeto, sintoma, prazo ou ausência de lacuna. A interface usa perguntas fixas e exibe no máximo uma pergunta opcional. Só a resposta digitada pelo cliente entra na descrição ou na preferência de prazo. A categoria deve pertencer aos candidatos consultados e o formulário a confere no catálogo do app. A urgência só entra por ação do cliente. A revisão do formulário precede a publicação. Em orçamento, o prestador pode partir do texto de um pedido que já tem permissão de ler ou escrever sobre um cliente próprio. A resposta pode incluir escopo, materiais, exclusões, condições e até três dúvidas. As dúvidas ficam visíveis para o prestador durante a revisão. A IA sugere itens, e o preço vem de referência selecionada ou de entrada manual. O aceite de mercado continua na proposta vinculada ao pedido e o de carteira continua no link do orçamento.

**Capacidade e desligamento.** A migração `20261129230938_ai_pilot_phase_a.sql` exige chave de servidor, consentimento, controle booleano de cada função, coorte com validade e orçamento diário positivo. Configuração ausente deixa o uso fechado. `request_assist_enabled` e `quote_assist_enabled` controlam funções independentes. O limite global usa `ai_pilot_daily_usd_micros` em milionésimos de dólar numa janela deslizante de 24 horas. Cada tentativa reserva 11.000 micros segundo o envelope conservador da tarifa Haiku 5.5, com entrada de requisição de até 24 kB, saída de até 700/1.200 tokens e SDK sem repetição automática nas duas funções. A admissão serializa a reserva global junto da cota existente de conta e soma limites de quatro tentativas por conta e função em 60 minutos e de 100 por função em 24 horas. A reserva em tentativas sem recibo permanece contabilizada. O teto externo da conta e a conciliação com o fornecedor devem ser conferidos na homologação.

**Quem entra (FD-14, DD227).** `private.ai_pilot_enabled` aceita a conta do grupo de teste ou a conta cujo número fixo (`private.ai_pilot_bucket`, 0 a 99) fica abaixo de `ai_pilot_percent`. As duas chaves, o percentual e o teto diário mudam em "O que está ligado", sem SQL, e a tela mostra o gasto das últimas 24 horas (`admin_ai_usage`). Visitante sem conta nunca entra.

**Segunda porta do pedido (SC-13, DD228).** `components/cliente/ServiceGuess.tsx` chama `request-assist` quando `isSure` da busca do aparelho responde não. As opções enviadas ao modelo saem de `_shared/request-candidates.ts`: as 20 melhores por palavras, com os termos de `_shared/intents.ts`, e depois os serviços do dia a dia. Depois de mudar `catalog/intents.json`, rode `node scripts/sync-intents.mjs`.

**Telemetria e acesso.** Uma tentativa recebe ID opaco e registra configuração, desfecho, latência do fornecedor, tokens quando reportados e custo aproximado quando a tarifa é conhecida. A entrega de telemetria de UI é de melhor esforço. O registro privado aceita eventos de sugestão apenas da conta que a recebeu. Conteúdo digitado, prompts e saídas ficam fora do registro. O expurgo diário remove tentativas com mais de 24 horas e acessos vencidos. O orçamento já reservado é preservado em caso de exclusão de conta até a janela expirar, com remoção do vínculo à conta. A operação deve consolidar contagens agregadas no mesmo período para acompanhar o piloto. Cuidado conserva seu contrato e sua própria liberação.

**Procedimento de homologação.** Usar a stack isolada e dados sintéticos. Primeiro correr os testes pgTAP, os fluxos web e `npm run test:e2e-functions`, que usa um fornecedor HTTPS simulado. Para validar a API real, confirmar a chave já provisionada no ambiente de teste e registrar orçamento e limites aprovados. Habilitar uma função de cada vez para contas controladas e com expiração. Ensaiar resposta válida, dados ausentes, saída inválida, limite, recusa, revogação de consentimento, isolamento, latência e retorno ao manual. Conferir os contadores no banco com o consumo do workspace Anthropic. Alterar a chave da função para `false` encerra novas admissões. Uma chamada já admitida pode terminar. Verificar novamente os fluxos manuais e registrar o resultado em O20. Os critérios de oferta, orçamento e abertura ficam em O08 e O09.

### Ensaio isolado com a API real

O script [`homologate-anthropic.ts`](../../scripts/homologate-anthropic.ts) exercita a API Messages com dois casos sintéticos e reaproveita os esquemas, as instruções e os validadores de pedido e orçamento, incluindo a verificação do trecho literal do resumo. A preparação funciona sem Supabase hospedado. A execução usa Node.js 22 ou superior e registra uma linha JSON por tentativa, inclusive em caso de falha. O relatório registra ID da chamada quando disponível, modelo solicitado, status HTTP, latência, consumo válido e resultado da validação. O resumo final inclui o SHA do checkout quando disponível, a janela UTC, tentativas, verificações aprovadas e custo estimado do consumo conhecido. Uma tentativa sem consumo válido ainda pode ter custo no fornecedor. Cada execução faz até duas chamadas, sem repetição automática. O valor de reserva para o ensaio é US$ 0,022 nas premissas documentadas. A fatura ou o relatório de uso do workspace de teste continua sendo a fonte de conciliação. [Tarifas Anthropic](https://platform.claude.com/docs/en/about-claude/pricing#model-pricing)

A partir de `apps/web`, confira o plano:

```sh
node --experimental-transform-types scripts/homologate-anthropic.ts --dry-run
```

No ambiente isolado, injete `WORKEASY_HOMOLOG_ANTHROPIC_API_KEY` pelo cofre e informe `WORKEASY_HOMOLOG_APPROVED_USD_MICROS` com o limite aprovado entre 22.000 e 100.000 milionésimos de dólar. Use um workspace de teste e confira as condições de cobrança antes da execução. Troque `--dry-run` por `--live` para executar as chamadas. Guarde o resultado e a conciliação no registro de homologação de O20.

A suíte Edge solicita o código ao Auth local em uma conta controlada e usa o OTP recebido pelo Mailpit para validar login, expiração, código incorreto, reutilização e logout. O CI reinicia o Auth após o Kong estar disponível e exige o código no HTML do modelo WorkEasy antes de iniciar `supabase functions serve`. A entrega em SMTP hospedado e o aceite em caixas de três provedores continuam em GUI-116. [Entrega e autenticação](../operacao/14-entrega-multiplataforma.md#modelos-de-e-mail-de-produção) · [Supabase CLI #4668](https://github.com/supabase/cli/issues/4668) · [Supabase CLI #5905](https://github.com/supabase/cli/issues/5905)
