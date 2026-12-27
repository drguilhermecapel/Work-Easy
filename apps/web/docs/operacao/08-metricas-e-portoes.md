# Métricas, portões e consultas (O08)

Documento O08 · métricas do concierge de 08/11 e protocolo de mobilidade proposto em 27/11/2026. As consultas do concierge ficam em [kpis.sql](kpis.sql).

> **Rascunho para revisão de advogado. Não é parecer jurídico.** Este é um documento operacional. Onde ele toca a regra de comissão, de pagamento retido ou de profissão regulamentada, o trecho vem marcado `[CONDICIONAL: depende de parecer]` e remete a `docs/DECISOES.md`.
>
> **Base em 27/11/2026.** O backend de produção foi implantado em 25/11 e a prerelease v0.1.1 acessou seu catálogo público. A publicação HTTPS e o teste de login têm pendências. Os registros consultados não trazem resultados de um piloto de viagens reais nem comprovam ativação de comissão ou pagamento retido. [Entrega O14](14-entrega-multiplataforma.md) · [Prerelease v0.1.1](https://github.com/drguilhermecapel/Work-Easy/releases/tag/v0.1.1) · [Decisões](../DECISOES.md)
>
> **Nenhum número deste documento é resultado.** Os limiares são do plano (O01) ou propostas minhas, marcadas `[proposta]`. A conferência local documentada em novembro usou dados sintéticos (seção 7). O experimento da seção 9 requer observações reais.

| Marca | Significa |
|---|---|
| `[PLANEJADO]` | não existe no produto hoje |
| `[CONDICIONAL: depende de parecer]` | só vale depois de resposta de advogado, contador ou conselho |
| `[estimativa]` | cálculo ou juízo meu, com a premissa ao lado |
| `[incerto]` | não consegui confirmar, ou o dado pode estar desatualizado |
| `[proposta]` | regra que eu sugiro; não vem do plano nem de `docs/DECISOES.md` |

**Como este documento se relaciona com o O01.** O O01 (plano de 45 dias) manda: "se uma definição aqui divergir do O08, vale o O08". As definições deste arquivo substituem as de O01 §5.1 e §11.1. As diferenças estão na seção 2.3, e a lista de correções ao O01 está na seção 8.

---

## Adendo de 21/12/2026: portões de partida e ciclo v2 (plano LO-02)

> **Desde 26/12/2026 (DD246)** não há mais distritos: o atendimento é na cidade de São Paulo e na região metropolitana inteiras. Onde esta página diz "distrito", leia "a região"; a partida são 8 diaristas aprovadas, de qualquer lugar dela, e o portão de cidade pede a região verde por 8 semanas.

**Célula de lançamento (plano, decisão 2).** Distritos: **Vila Mariana, Saúde e Moema** (slugs `vila-mariana`, `saude`, `moema`). Ocupações: **diarista e passadeira**, as duas com política conferida em `catalog/policies.json`. Ordem de abertura seguinte, sempre por portão: Campo Belo (`campo-belo`), Cursino (`cursino`), Ipiranga (`ipiranga`) e Jabaquara (`jabaquara`). Fora da célula, cliente e quem quer trabalhar vão para a lista de espera que já existe (`waitlist_entries`); a fila por distrito aparece ao lado de cada distrito em Administração > Configurações > Bairros do piloto e é o sinal de expansão. A referência no código é `config/launchCell.ts`; o filtro só vale quando você grava os 3 distritos ali (um toque em "Marcar só a célula de lançamento").

**Ciclo v2, por portões e não por datas (plano, seção 5, Fase 4).** Substitui G1 a G4 da seção de portões para a célula; o ritmo é o seu (seção 7 do plano), e a partida prevista fica entre as semanas 8 e 12 do plano. As definições de pedido válido, proposta qualificada, serviço pago e o que não conta continuam as de antes.

| Portão | Meta | Fonte de medição |
|---|---|---|
| **Partida** | 8 diaristas aprovadas, com pelo menos 5 atendendo cada distrito e com dia livre na semana; passadeira abre com 5 aprovadas. CNPJ aberto. Textos em vigor, ou decisão sua registrada de começar antes do parecer com a comissão desligada. Resposta escrita a A01, A02, A08 e A12, ou decisão sua registrada assumindo o risco. Conta de pagamento de produção aberta e homologação do Asaas pedida, com prazo por escrito. Devolução ensaiada 1 vez. Véspera do pagamento concluída (LO-10) | Aprovados por ocupação e distrito: `kpis.sql`, Q12 (ler só as linhas dos 3 distritos). Dia livre: agenda de cada aprovada. Atos: evidência anotada em `docs/ESTADO.md` |
| **G1 (revisto)** | Primeiro serviço pago e avaliado em até 6 semanas depois da partida | `kpis.sql`, Q01 e Q02, mais avaliação publicada do mesmo atendimento |
| **G2** | 20 serviços pagos em até 10 semanas, com disputas abaixo de 10% dos pagos e 80% dos serviços concluídos pagos no app | Q02 (pagos), Q10 (disputas), Q06 (parcela paga no app) |
| **G3** | 70% dos pedidos válidos com proposta em até 2 h, com no mínimo 30 pedidos válidos, e 8 pedidos válidos por semana | Q03, linha `TOTAL`, só com os 3 distritos e as 2 ocupações |
| ~~G4~~ | Fora deste ciclo: a linha Cuidado não entra na célula | Q09 continua disponível, sem portão |

## Adendo de 21/12/2026: os 4 níveis de portão (plano LO-06)

Valem para abrir uma categoria, um distrito, uma cidade ou um país. Substituem, para a célula, as regras de expansão da seção 3 ("Fase 2" e "Expansão de distritos e categorias do concierge"). Fora de São Paulo, só serviços (plano, decisão 17). Os números do banco aparecem no admin, em Painel, "Portões de abertura" (função `admin_liquidity_gates`), e nas consultas Q14 a Q16 de `kpis.sql`, com a mesma conta.

| Nível | Abre quando | Do banco | À mão |
|---|---|---|---|
| **Categoria** (uma ocupação num distrito) | 5 aprovados na ocupação e no distrito; 3 pedidos válidos em 14 dias; política da ocupação conferida | Q14 | — |
| **Distrito** (o seguinte da ordem do adendo LO-02) | 2 semanas ISO completas e seguidas com 8 pedidos válidos da célula e 70% deles com proposta em 2 h; 5 aprovados que atendem o distrito novo; suas horas abaixo de 10 por semana | Q15 (semanas), Q14 (aprovados) | Horas (ESTADO) |
| **Cidade** (outra cidade, só serviços) | 3 distritos com o portão de distrito verde por 8 semanas; 200 serviços pagos no total e 100 nos últimos 30 dias; recompra de 30% em 30 dias; disputas abaixo de 5% dos pagos; comissão ligada e conferida com o extrato; 80% dos pagos sem toque da operação; segunda pessoa operando; na cidade nova, 1 responsável local e 10 aprovados por ocupação | Q15 (distritos verdes), Q16 (pagos, recompra, disputas) | Conciliação, pagos sem toque, segunda pessoa, responsável local |
| **País** (só serviços; o primeiro é Portugal) | 2 cidades no portão de cidade por 3 meses; 1.000 serviços pagos por mês; comissão cobrindo o custo fixo por 3 meses; segunda moeda testada no ensaio; parecer jurídico local | Q16 (pagos em 30 dias) | Cidades, custo fixo, moeda, parecer |

**Simplificações, escritas para não enganar.** "Proposta em 2 h" conta da criação do pedido; o Q03 continua sendo a medida fina do G3, com o relógio na janela de atendimento. Pago é atendimento com pagamento recebido (`received`, `confirmed`, `held` ou `released`), no dia do primeiro recebimento. Recompra é o cliente cujo segundo serviço pago veio até 30 dias depois do primeiro, entre os clientes com o primeiro pago há pelo menos 30 dias. Disputa é atendimento pago que passou pelo estado `disputed`. A tela lê as tabelas do negócio, e não `product_events`, porque os eventos não guardam o distrito. Itens à mão aparecem na tela com a marca "À mão": confira e anote no ESTADO.

## 0. Como usar

| Quando | O que rodar | O que olhar |
|---|---|---|
| Toda sexta (revisão de 60 min, O01 §12) | `kpis.sql` com `ate` na sexta da semana | semáforo da seção 4; blocos A a G |
| 30/11 (D22) | `kpis.sql` com `semana_ref=2026-11-23` | Q04b, lista de ativação de quem não teve agenda na semana anterior |
| CP2, CP3... (O01 §5.3) | `kpis.sql` com `janela_g3=2026-11-09` | G3 acumulado desde o D1 (a janela padrão começa no D22) |
| 21/12 (D43) | `kpis.sql` com `ate=2026-12-20` | semanas 5 e 6 fechadas: G1 e tabela de semanas |
| 23/12 (D45) | `kpis.sql` com `ate=2026-12-23` | os portões aplicáveis (seção 2) e a decisão (seção 5) |
| A cada 2 semanas, a partir da rodada zero (plano de 21/12/2026) | Rodada com 5 leigos pelo protocolo `27-teste-com-leigos.md`; painel "Onde as pessoas param" no `/admin` | quantos de 5 concluíram cada tarefa sem ajuda; portão da fase (4 de 5) e da jornada em `on` (8 de 10 em 2 rodadas) |

Comando (guarde a URL do banco fora do repositório e do histórico do shell):

```bash
psql "$PGURL" -X --csv \
  -v desde=2026-11-09 -v ate=2026-12-20 -v janela_g3=2026-11-30 \
  -v semana_ref=2026-11-23 -v "contas_teste={<uuid>,<uuid>}" \
  -v "pagamentos_teste={<uuid>}" \
  -f docs/operacao/kpis.sql > ~/privado/kpis-2026-12-20.csv
```

- `contas_teste`: os `user id` de todas as contas de teste, da planilha `contas_de_teste` (O01, 11.3). Inclua as suas contas, as de familiares e as de funcionários. Sem essa lista, a consulta conta testes como clientes e prestadores.
- `pagamentos_teste`: os UUIDs de `payments.id` conciliados como ensaio, inclusive cobranças de R$ 1,00 autorizadas no roteiro P5. Registre os UUIDs internos na planilha privada. O parâmetro usa uma lista vazia por padrão.
- O arquivo roda dentro de `BEGIN READ ONLY ... ROLLBACK`: um comando de escrita falha e nada é gravado.
- Requer psql 12 ou superior (`--csv`); o `\if` do arquivo pede 10. Antes de rodar: `mkdir -p ~/privado`.
- A saída contém nomes (Q04b) e números de pessoas. Fica fora do repositório (O01, 11.4). No repositório entram só números agregados.

---

## 1. Estrela e guardas

| # | Métrica | Definição | Fórmula | Fonte (tabela.coluna) | Meta ou limite | Cadência | Consulta |
|---|---|---|---|---|---|---|---|
| E | **Serviços concluídos e pagos no app** (estrela, por mês) | Atendimento que chegou a `completed` ou `released`, de origem `platform` ou `own`, com pagamento `received` ou `confirmed`; mais orçamento aceito com pagamento recebido | contagem por mês de `booking_events.at` onde `to_status = 'completed'`; orçamento pelo mês do primeiro `coalesce(payments.received_at, payments.updated_at)` elegível | `bookings.status`, `bookings.origin`, `booking_events.to_status/at`, `payments.booking_id/quote_id/status/updated_at`, `quotes.status` | Sem meta mensal no plano. No D45, G2 ≥ 20 acumulados (seção 2). A meta mensal sai do memorando do D45 `[proposta]` | mensal; semanal na revisão | Q01 |
| G1 | **Prestadores ativos na agenda por semana** (guarda: prestadores ativos semanais) | Prestador aprovado com ao menos um evento de agenda na semana ISO (seção 2) | `count(distinct prestador)` por semana | `booking_events.actor_id/to_status/at`, `bookings.provider_id`, `availability.provider_id/created_at`, `time_off.provider_id/created_at`, `providers.status` | ≥ 30 nas semanas 5 e 6 (O01, G1) | semanal | Q04 (lista: Q04b) |
| G3 | **Liquidez por categoria e distrito** (guarda: propostas qualificadas em 2 h) | Pedido válido com proposta qualificada entregue dentro de 2 h do relógio (seção 2) | Propostas qualificadas em 2 h ÷ pedidos válidos, por categoria e distrito | `requests`, `proposals.created_at/available_from`, `neighborhoods.slug` e planilha `pedidos` | ≥ 70% com ≥ 30 pedidos válidos (O01, G3). Abaixo de 30 pedidos o resultado é "sem prova" | semanal; em cada CP | Q03 e conferência na planilha. Demanda fora do escopo em Q03b |
| G2 | **Serviços pagos pela plataforma** (guarda: caixa) | Serviço com pagamento recebido ou confirmado (seção 2) | contagem e soma de `payments.amount_cents` por trilha, categoria e prestador | `booking_events` (`to_status = 'paid'`), `payments.status/amount_cents/booking_id/quote_id`, `quotes.status` | ≥ 20 no D45 (O01, G2) | semanal | Q02 |
| P1 | **Parcela paga no app** (indício de vazamento) | Atendimentos de origem `platform` concluídos no período que têm pagamento recebido ou confirmado | pagos no app ÷ concluídos (só origem `platform`) | `bookings.origin/status`, `booking_events` (`completed`), `payments` | Sem meta no plano. Sinal de investigação: queda de 10 pontos em duas semanas seguidas `[proposta]`. Não há tática contra o cliente (O01, 10.4) | semanal | Q06 |
| ~~P2 a P4~~ | **Pro (aposentado em 21/12/2026)** | O Pro deixou de existir: a receita é a comissão de 10% por serviço, sem mensalidade (D14). Q07 e Q08 saíram de `kpis.sql` (plano LO-06) | — | — | — | — | — |
| C1 | **Custo por prestador aprovado e por serviço pago** (CAC) | (gasto de aquisição + horas do fundador × valor da hora) ÷ prestadores aprovados no período (ou serviços pagos) | fórmula ao lado; os numeradores ficam fora do banco | Denominadores: `audit_log` (`provider.status` de `draft`/`pending_review` para `approved`), Q02. Numeradores: planilhas `dinheiro` e `horas` (O01, 11.2) | Sem meta no repositório. O memorando do D45 fixa o teto `[proposta]` | D45 e mensal | Q11 + planilhas |
| I1 | **Incidentes** | Ocorrências com gravidade (O01, 11.1) | contagem por gravidade | planilha `incidentes` e `cuidado`; sinais do banco: suspensões e alertas da seção 1 (Q10) | Dano físico ou conduta grave: suspender o prestador e pausar a linha (O01, 13.4) | semanal | Q10 + planilha |
| V1 | **Violações de regra** | Promessa proibida, documento fora do app, dinheiro fora do Asaas (O01, 11.1). Só a parte de dinheiro aparece no banco | contagem | planilha `incidentes`; Q10 para alertas de dinheiro | 0 | semanal | planilha + Q10 |
| L5 | **Resposta ao pedido** (plano SC-14) | Pedidos com 1 proposta em 30 min e com 3 em 24 h; mediana até a primeira; concluídos pagos no app e avaliados | respondidos ÷ pedidos com o prazo já vencido | `requests`, `proposals`, `bookings`, `payments`, `reviews` | Leia com Q14: a meta de abertura continua 70% com proposta em 2 h | semanal | Q18 |
| D1 | **Disputas** (coorte de pagos) | Atendimentos com pagamento confirmado no período que alguma vez foram para `disputed` | disputados ÷ pagos no período | `booking_events.to_status = 'disputed'`, `bookings.status`, `payments.status` | Abaixo de 10% (DECISOES, seção 4, item 4: condição da comissão). Fora da Fase 1 pelo O01, mas medida desde o D1 | semanal | Q10 |
| H1 | **Horas do fundador** | Soma das horas por semana, por categoria (R, O, D, C, E, P, M, A, B) | soma da planilha `horas` | planilha `horas` (não está no banco) | Teto de 60 h por semana. Duas semanas seguidas acima: corte (O01, 13.4 item 6 e 13.5) | diária e semanal | planilha (Q13 explica) |
| O1 | **Oferta por ocupação e distrito** (cobertura e freio) | Prestadores aprovados por ocupação e distrito, contra pedidos dos últimos 14 dias | contagem de aprovados e de pedidos por par | `provider_occupations.approved/registry_status`, `provider_neighborhoods`, `providers.status`, `requests` | Menos de 5 aprovados: recrutar reposição (O01, D24). 8 ou mais aprovados e menos de 3 pedidos em 14 dias: freio, não recrutar mais (O01, seção 4) | semanal | Q12 |
| F1 | **Funil de prestadores** | Etapas do O01, 5.2 | contagem por etapa (acumulado) | `audit_log` (`provider.submitted`), `providers.status`, `availability`, `services`, `provider_neighborhoods`, `provider_clients`, `bookings` (`origin = 'own'`), `provider_payment_accounts.status`, `proposals`, `bookings`/`quotes` com pagamento | 50 aprovados no D45 (O01, 5.2). Agenda ativa: 5 dos 6 itens do banco | semanal | Q05 |
| A1 | **Alertas de dinheiro** | Entradas do `audit_log` que dizem que o dinheiro saiu do esperado | contagem por tipo; "em aberto" = sem tratamento depois | `audit_log.action` (`payment.refund_failed`, `payment.received_after_cancel`, `payment.void_paid`, `payment_event.failed`, `payment_event.unverified`) | 0 em aberto. Qualquer alerta pausa o fluxo afetado até a causa (O01, 13.4 item 2) | semanal e a cada alerta | Q10. Em aberto só para `payment.refund_failed` e `payment.received_after_cancel`; os outros três entram como contagem. O bloco de integridade do Q10 também lista `occupation.approval_revoked`, que não é dinheiro |

---

## 2. Portões G1 a G4 (O01, seção 5.1)

As metas vêm do O01. As definições operacionais abaixo são as do banco. Cada portão é verde quando a consulta indicada atinge a meta.

### 2.1 Definições

| Portão | Meta | Conta | Não conta | Janela | Consulta e linha |
|---|---|---|---|---|---|
| **G1** | ≥ 30 prestadores ativos em cada uma das semanas 5 (07/12 a 13/12) e 6 (14/12 a 20/12) | Prestador **aprovado** com ao menos um evento de agenda na semana ISO (segunda a domingo, horário de São Paulo): (a) `booking_events` com `actor_id` = `bookings.provider_id` ao criar, aceitar, iniciar ou concluir um atendimento; (b) `availability.created_at` (horário cadastrado); (c) `time_off.created_at` (folga cadastrada). Semana sem linha conta como zero | Ação de cliente; cancelamento; eventos de atendimentos de contas de teste (cliente ou prestador na lista); plantão do Cuidado (`shifts`), que não é agenda; evento feito por você no aparelho do prestador | D1 a D45 | Q04: linhas `2026-12-07` e `2026-12-14` |
| **G2** | ≥ 20 serviços pagos pela plataforma (acumulado até o D45) | Atendimento ou orçamento aceito com ao menos um pagamento `received` ou `confirmed` elegível. Conta uma vez por serviço. Reembolso ou estorno tira o respectivo pagamento | Serviços que envolvam prestador ou cliente de atendimento em `contas_teste`. Pagamentos com pagador em `contas_teste` ou UUID em `pagamentos_teste`. Plantões do Cuidado | D1 a D45 | Q02: soma das linhas |
| **G3** | ≥ 70% dos pedidos válidos com proposta qualificada em até 2 h, com no mínimo 30 pedidos válidos | Pedido válido em categoria de lançamento e distrito do piloto. O relógio começa no recebimento durante o atendimento ou na próxima abertura. Considere a primeira proposta de prestador elegível com preço e disponibilidade, entregue ao cliente. Use Q03 para a Trilha A e a planilha para a Trilha B. | Pedido de ensaio, de cliente que cancelou ou deixou uma pergunta sem resposta por 2 h, e pedido fora do escopo. Registre os motivos na planilha. | D22 a D45 (30/11 a 23/12) | Q03, linha `TOTAL`, e conferência na planilha |
| **G4** | ≥ 3 famílias na linha Cuidado | Casa (`households`) com ao menos um plantão `completed` cuja saída (`checkins.at`) ocorreu no período. A entrada deve estar registrada e o relatório do dia (`daily_reports.created_at`) deve ser anterior ao corte. | Casa de teste ou de familiar seu. Casa com incidente grave aberto, conforme a planilha `cuidado`. | D1 a D45 | Q09, primeira linha, e planilha `cuidado` |

**Regra de conta (O01, 13.3).** **n** é o número de portões aplicáveis (quatro com G4 e três quando a decisão registrada deixa Cuidado fora). **g** conta os portões aplicáveis verdes. **m** é o menor percentual da meta entre os portões aplicáveis medidos que não ficaram verdes. Em G1, use o menor total entre as duas semanas e divida por 30. Em G2, divida os serviços por 20. Em G3, divida o percentual por 70%. Em G4, divida as famílias por 3. A falta de evidência de um portão aplicável ou de 30 pedidos válidos em G3 deixa o D45 **sem prova**. Os gatilhos imediatos continuam aplicáveis.

Em G4, o corte é o menor valor entre o horário da leitura e a meia-noite de São Paulo após `ate`. A saída pode cair no período mesmo quando o plantão começou no dia anterior. Relatórios entregues a partir do corte ficam fora da apuração. Concilie a primeira linha de Q09 com a planilha `cuidado` para excluir casas com incidentes graves abertos e incluir os plantões elegíveis feitos fora do app. Conte cada casa uma vez, mesmo que apareça nas duas fontes. [Definição de G4 e dependência de P11 no O01](01-plano-de-45-dias-concierge.md#51-os-quatro-portões-com-definição-operacional-proposta)

### 2.2 Como ler G3

- Q03 usa o menor valor entre o fim de `ate` e o horário da leitura como corte para pedidos e propostas. Propostas registradas antes do pedido ficam fora. `com_proposta_em_2h` e `percentual_2h` mostram o teto da Trilha A com base em propostas registradas por prestadores fora da lista de teste.
- `com_disponibilidade_em_2h` e `percentual_com_disponibilidade_2h` mostram pedidos com uma proposta registrada no prazo e um `available_from` preenchido na leitura, a partir do dia local da proposta. A planilha confirma a entrega e a qualificação, inclusive quando a disponibilidade foi combinada por mensagem, e acrescenta a Trilha B. Confira uma amostra de 10 propostas por semana e registre a evidência usada na decisão do portão.
- `pedidos_com_janela_aberta_no_corte` mostra quantos pedidos ainda podem receber proposta dentro do prazo após `ate`. Concilie esses casos antes de fechar a leitura do G3.
- A janela segue a seção 8.3 do O01. Segunda a sexta, das 8h às 17h30. Sábado, das 8h às 14h. Domingo abre na segunda às 8h, conforme o critério adotado neste relatório.
- Feriados não são descontados do relógio. Em feriado, ajuste na planilha.
- Q03 usa `janela_g3` (padrão 30/11). Para o acumulado desde o D1, rode com `janela_g3=2026-11-09`.

### 2.3 Correspondência com os indicadores do O01

1. **G1, "atendimento criado por ele"**: o O01 §5.1 usa `booking_events.actor_id` e remete a este item. `bookings` não guarda quem criou. Quem fez a mudança fica em `booking_events.actor_id`, gravado pelo trigger de histórico em todo `INSERT` e `UPDATE` de status (`private.log_booking_status`, `20261019000005_bookings.sql`).
2. **G1, contas de teste**: o O01 §5.1 e esta consulta excluem eventos de um atendimento cujo cliente ou prestador seja de teste, mesmo se o outro participante for real.
3. **P1 (parcela paga)**: o indicador usa os atendimentos concluídos de origem `platform`, conforme O01 §11.1; excluir participantes de teste.
4. **Estrela (E)**: o O01 (§11.1) dá o mesmo nome ao G2, acumulado e sem exigir conclusão. A estrela é mensal e exige conclusão; G2 exige só pagamento.
5. **D1 (disputa)**: o O01 diz "atendimentos `disputed`". Aqui é a coorte de pagos, que é o denominador do DECISOES, seção 4.

---

## 3. Fases e portões

**Atenção com a palavra "fase".** O repositório usa "fase" pelo menos em dois sentidos: fase de construção (`ARQUITETURA.md`: prerender de SEO e assistente de IA são "fase 3") e fase de lançamento (O01: "Fase 1" é o concierge de 45 dias). Este documento usa o segundo.

**Datas.** D1 = 09/11/2026 e D45 = 23/12/2026 são o calendário de referência do O01 (seção 2, "Regra do relógio"). O D1 real é a primeira segunda-feira com os itens P1, P3, P4, P6 a P10 e P13 verdes; se ele mudar, mudam as datas deste documento.

**Confirme antes de usar:** o plano estratégico privado não estava acessível (O01, 16.3). As fases 2 e 3 abaixo são a sequência que os documentos do repositório permitem: o "continuar" do O01 (13.3) abre "segundo conjunto de distritos ou novas categorias"; o DECISOES coloca a comissão e o pagamento retido depois. `[incerto: confirmar com o plano privado]`.

| Fase | Objetivo | Portões e limiares | Consultas | Quando decidir |
|---|---|---|---|---|
| **1. Concierge de 45 dias** (D1 09/11/2026 a D45 23/12/2026) | Provar o ciclo completo com dinheiro real, uso semanal da agenda e demanda | G1 ≥ 30 nas semanas 5 e 6; G2 ≥ 20 acumulados; G3 ≥ 70% com ≥ 30 pedidos válidos; G4 ≥ 3 famílias (só com P11 verde) | Q04, Q02, Q03, Q09 | D45, pela regra da seção 5 (O01, 13.3) |
| **2. Ampliação de território e categorias** (só se a Fase 1 disse "continuar") | Crescer a oferta e a demanda sem mexer em dinheiro | Novo distrito: 2 semanas seguidas com G3 ≥ 70% e ≥ 8 pedidos válidos por semana (regra do O01, 3.4, que ele marca como proposta). Nova categoria: ≥ 5 aprovados na ocupação e no distrito e ≥ 3 pedidos em 14 dias `[proposta]` | Q03, Q03b, Q12 | Por distrito ou categoria, com o mesmo semáforo |
| **3. Dinheiro na plataforma e Cuidado aberto ao público** | Comissão, depois pagamento retido; menu Cuidado divulgado | Comissão: os cinco portões de DECISOES, seção 4 (parecer escrito; conta Asaas de produção aprovada e split real de R$ 1,00 conferido no painel do Asaas; termos e política publicados; ≥ 20 serviços pagos com menos de 10% em disputa; cadastro fiscal coletado). Pagamento retido: parecer, instituição autorizada fazendo a custódia e ≥ 12 meses de operação. Cuidado: pessoa jurídica aberta, seguro de responsabilidade civil cotado, parecer trabalhista e ≥ 3 famílias atendidas em modo concierge (DECISOES, seção 5) `[CONDICIONAL: depende de parecer]` | Q02 (serviços pagos), Q10 (disputas), Q09 (famílias) | Só com todos os itens. Nenhum número do banco substitui parecer |


### Expansão de distritos e categorias do concierge

A avaliação usa os limiares propostos no O01 §3.4 e no O08. A decisão de continuidade deve constar no D45 antes de qualificar novos recortes. O mínimo de 30 pedidos de D22 a D45 pertence ao G3 do piloto. A expansão territorial usa duas semanas ISO completas e consecutivas, com pelo menos oito pedidos válidos e 70% em cada uma. A expansão de categoria é avaliada por ocupação e distrito, com cinco prestadores aprovados e três pedidos válidos nos 14 dias incluídos até a data de corte. [O01](01-plano-de-45-dias-concierge.md#34-alternativa-b5-e-regras-para-mudar) · [GUI-137](https://linear.app/guilherme-capel/issue/GUI-137/expandir-distritos-e-categorias-do-concierge)

- **Distrito.** Registrar o distrito medido, o distrito candidato e as duas segundas-feiras que iniciam as semanas avaliadas, no fuso de São Paulo. Onde o Q03 cobre o recorte, extrair cada semana separadamente e reconciliar as linhas do distrito por categoria, sem somar subtotais. Para o numerador, confirmar a entrega no prazo e a qualificação da proposta, incluir a Trilha B pela planilha e deduplicar as trilhas por pedido. Resolver as janelas de duas horas ainda abertas antes de concluir a leitura. Para recortes fora do Q03, o Q03b conta demanda fora do escopo em conjunto. Usar evidência conciliada do recorte registrado para medir o G3 semanal.
- **Categoria.** Confirmar prestadores distintos, aprovados para a ocupação e com cobertura no distrito, além dos pedidos válidos na mesma célula. O Q12 cobre as ocupações e os distritos do recorte atual e omite pares sem aprovados. Para uma nova ocupação ou distrito, conferir o cadastro e o inventário de pedidos no recorte, excluindo testes, cancelamentos e outras invalidações do O01 §5.1.
- **Decisão e acompanhamento.** Arquivar data, recorte, fonte, numerador, denominador e decisão por candidato. Nos cortes de 30, 60 e 90 dias após a abertura, comparar o mesmo recorte de oferta, pedidos válidos, proporção no prazo e serviços pagos. Registrar o período e o tamanho de cada coorte.

#### Ensaio dos critérios de expansão

A consulta usa agregados fictícios. `conferido` representa a conciliação documental do recorte e da janela; `abertas_s1` e `abertas_s2` contam os prazos de proposta ainda pendentes no encerramento da leitura. Os limiares são comparados com as contagens inteiras, antes de arredondar um percentual para exibição.

```sql
with distritos (
  caso, d45, semana1, semana2, validos_s1, qualificados_s1, abertas_s1,
  validos_s2, qualificados_s2, abertas_s2, conferido
) as (values
  ('distrito-limiar', 'continuar', date '2027-02-01', date '2027-02-08', 10, 7, 0, 8, 6, 0, true),
  ('distrito-volume', 'continuar', date '2027-02-01', date '2027-02-08', 7, 7, 0, 8, 6, 0, true),
  ('distrito-proposta', 'continuar', date '2027-02-01', date '2027-02-08', 8, 5, 0, 10, 10, 0, true),
  ('distrito-arredondamento', 'continuar', date '2027-02-01', date '2027-02-08', 999, 699, 0, 8, 6, 0, true),
  ('distrito-janela', 'continuar', date '2027-02-01', date '2027-02-08', 10, 7, 1, 8, 6, 0, true),
  ('distrito-semanas', 'continuar', date '2027-02-01', date '2027-02-15', 10, 7, 0, 8, 6, 0, true),
  ('distrito-contagem', 'continuar', date '2027-02-01', date '2027-02-08', 8, 9, 0, 8, 6, 0, true),
  ('distrito-d45', 'corrigir', date '2027-02-01', date '2027-02-08', 10, 7, 0, 8, 6, 0, true)
),
categorias (caso, d45, corte, aprovados, pedidos_14d, conferido) as (values
  ('categoria-limiar', 'continuar', date '2027-02-14', 5, 3, true),
  ('categoria-oferta', 'continuar', date '2027-02-14', 4, 3, true),
  ('categoria-demanda', 'continuar', date '2027-02-14', 5, 2, true),
  ('categoria-conferencia', 'continuar', date '2027-02-14', 5, 3, false),
  ('categoria-sem-contagem', 'continuar', date '2027-02-14', null, 3, true),
  ('categoria-d45', null, date '2027-02-14', 5, 3, true)
)
select caso,
       case
         when d45 is distinct from 'continuar' then 'aguarda_d45'
         when conferido is not true
           or num_nulls(semana1, semana2, validos_s1, qualificados_s1, abertas_s1,
                        validos_s2, qualificados_s2, abertas_s2) > 0
           or extract(isodow from semana1) <> 1
           or semana2 <> semana1 + 7
           or qualificados_s1 not between 0 and validos_s1
           or qualificados_s2 not between 0 and validos_s2
           or abertas_s1 <> 0 or abertas_s2 <> 0 then 'sem_prova'
         when validos_s1 >= 8 and 10::bigint * qualificados_s1 >= 7::bigint * validos_s1
          and validos_s2 >= 8 and 10::bigint * qualificados_s2 >= 7::bigint * validos_s2
           then 'criterio_atendido'
         else 'abaixo_do_limiar'
       end as resultado
  from distritos
union all
select caso,
       case
         when d45 is distinct from 'continuar' then 'aguarda_d45'
         when conferido is not true or num_nulls(corte, aprovados, pedidos_14d) > 0
           or aprovados < 0 or pedidos_14d < 0 then 'sem_prova'
         when aprovados >= 5 and pedidos_14d >= 3 then 'criterio_atendido'
         else 'abaixo_do_limiar'
       end
  from categorias
 order by caso;
```

| Resultado do ensaio | Casos |
|---|---|
| `criterio_atendido` | Distrito com 7/10 e 6/8 nas duas semanas. Categoria com cinco aprovados e três pedidos. |
| `abaixo_do_limiar` | Distrito com sete pedidos em uma semana 5/8 no prazo em uma semana ou 699/999, que arredonda para 70,0%. Categoria com quatro aprovados ou dois pedidos. |
| `sem_prova` | Distrito com janela pendente, semanas não consecutivas ou mais propostas qualificadas que pedidos. Categoria com conferência ou contagem ausente. |
| `aguarda_d45` | D45 registrou corrigir para o cenário de distrito. O cenário de categoria está sem decisão. |

Em campo, `criterio_atendido` indica que os números e a conferência informados satisfazem a regra. Produto e Operações registram o recorte aprovado, a data de abertura e o início das coortes.

### Transição do Pro para comissão recorrente

A D14 separa a comissão sobre serviços intermediados, a mensalidade Pro e a comissão de cada trecho de corrida. A revisão comercial é por ocupação e versão dos termos, com vigência prospectiva. Abertura e conciliação do transporte seguem os portões próprios do primeiro turno. [D14](../DECISOES.md#d14-rede-direta-de-motoristas-e-comissão-recorrente-de-10) · [GUI-140](https://linear.app/guilherme-capel/issue/GUI-140/validar-transicao-prospectiva-de-pro-para-comissao-recorrente)

| Verificação | Evidência técnica | Evidência de aceite |
|---|---|---|
| Ocupação, versão e adesão | A política deve estar conferida e permitir comissão. O servidor registra o aceite por versão e impede sobreposição de vigências. Um pedido ou proposta anterior mantém a condição contratada. | Jurídico e Financeiro documentam a lista de ocupações, o fundamento, a versão dos termos, a vigência e o aceite do prestador. |
| Renovação ou saldo Pro | A última ocupação legada só migra após cancelar a renovação quando houver assinatura remota. O período pago é preservado sem comissão sobre serviços cobertos. Em conta mista, o Pro continua disponível para ocupações legadas. | Conferir no Asaas o fim da renovação, o período já pago, eventual ajuste de saldo e a comunicação e o aceite do prestador. |
| Cobrança, repasse e alertas | O valor recorrente usa 10% em centavos inteiros na contratação. O checkout verifica a cobertura do repasse fixo. Divergência bloqueia a emissão ou reuso da cobrança e aparece para o Financeiro. | Conciliar o split real controlado de R$ 1,00 no WorkEasy e no Asaas, incluindo bruto, tarifa, líquido, repasse e status. Registrar assinatura, serviço e cada trecho de corrida nas trilhas respectivas. |
| Portões da seção 4 de DECISÕES | Q02 conta serviços pagos e Q10 calcula a taxa de disputa da coorte de atendimentos pagos. Aplicar os mesmos cortes de data e excluir as contas e os pagamentos de ensaio pelas referências conciliadas. | Parecer escrito, conta de produção aprovada e split conciliado, termos e privacidade publicados, pelo menos 20 serviços pagos com menos de 10% em disputa e cadastro fiscal coletado. |

A leitura de 03/12/2026 às 04h18 BRT encontrou `commission_enabled`, `service_recurring_commission_enabled` e `escrow_enabled` desligados. Havia zero versões vigentes, zero adesões, zero carteiras de prestador ativas com ID no PSP e zero pagamentos de serviços com estado `received` ou `confirmed`. Com denominador vazio, a taxa de disputa fica sem valor. A prova de cobrança com o Asaas real continua pendente.

A suíte pgTAP da `main` em `64b619f` aprovou os casos de transição, incluindo o período Pro, a ocupação restrita, a recorrência e o congelamento de valores já aceitos. As suítes focadas de pagamento, webhook e assinatura passaram em 185 testes. [pgTAP de comissão](../../supabase/tests/database/20261127_service_commission.test.sql) · [CI de banco](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47055950404/job/144079230434) · [Consultas Q02 e Q10](kpis.sql)

---

## 4. Painel da revisão semanal

Layout para a revisão de sexta (O01, seção 12). Uma tela, na ordem de leitura. Os valores vêm do CSV de `kpis.sql`; os campos manuais vêm da planilha.

| Bloco | Conteúdo | Fonte | Regra de cor |
|---|---|---|---|
| **Linha 0: semáforo** | G1 (ativos na semana 5 e 6), G2 (acumulado), G3 (percentual em 2 h, com número de pedidos válidos), G4 (famílias). Para cada um: valor, ritmo do CP (O01, 5.3), limite vermelho | Q04, Q02, Q03 (TOTAL), Q09 | Verde: no ritmo ou acima. Amarelo: de 70% a 99% do ritmo. Vermelho: abaixo de 70% do ritmo (O01, 13.1). G3 com menos de 30 pedidos válidos: "sem prova", cinza |
| **A. Oferta** | Funil do O01, 5.2 (cadastros, aprovados, agenda ativa, recebimento ativo, primeira proposta, primeiro pago). Cobertura por ocupação e distrito com alerta de freio ou reposição | Q05, Q12 | Freio e reposição em destaque |
| **B. Demanda e liquidez** | G3 por categoria e distrito, com mediana em minutos. Demanda fora do escopo, contada à parte | Q03, Q03b | Célula com menos de 3 pedidos válidos: cinza (amostra pequena) |
| **C. Dinheiro** | Serviços pagos por trilha e categoria (Q02). Estrela por mês (Q01). Parcela paga no app (Q06). Disputas da coorte (Q10). Alertas em aberto (Q10). Custo (C1, planilha) | Q01, Q02, Q06, Q10, Q11 | Alerta em aberto: vermelho. Disputa de 10% ou mais: amarelo |
| **D. Uso** | Prestadores ativos por semana (Q04). Lista de ativação: quem não teve agenda na semana anterior (Q04b) | Q04, Q04b | Q04b só na pasta privada |
| **E. Cuidado** | Famílias com plantão concluído e relatório (Q09). Plantões por semana: marcados, concluídos, cancelados, faltas, sem cuidador | Q09 | Sem cuidador em semana com plantão marcado: amarelo |
| **F. Portões de abertura** | Placar da célula por ocupação e distrito (Q14), semanas por distrito (Q15) e números de cidade e país (Q16); a mesma conta aparece no admin, em Painel, "Portões de abertura" | Q14, Q15, Q16 | Conforme o adendo do plano LO-06 (início deste documento) |
| **G. Qualidade, incidentes e horas** | Suspensões no período e alertas por tipo (Q10). Incidentes (planilha `incidentes`). Violações (planilha, meta zero). Horas por categoria e total (planilha `horas`) | Q10, planilhas | Qualquer incidente grave: seção 5, gatilho imediato. Horas acima de 60: amarelo |
| **H. Decisão desta semana** | Uma alavanca. Regra aplicada (continuar, corrigir, pivotar, parar). O que deixo de fazer | manual (O01, 12) | Uma alavanca por semana |

---

## 5. O que cada resultado decide

### 5.1 Regra do D45 (O01, 13.3) `[proposta]`

| Decisão | Regra | O que fazer |
|---|---|---|
| **Continuar** | g = n | Abrir a Fase 2 (seção 3). Comissão e pagamento retido seguem desligados até os portões do DECISOES, seção 4 |
| **Corrigir** (uma vez, até 15 dias, uma alavanca) | g ≥ 2 **e** m ≥ 50% | Escolher uma alavanca no D45. Nenhum escopo novo. Reavaliar com a mesma regra |
| **Pivotar** | g ≤ 1 **ou** m < 50% | Mudar uma variável estrutural (distritos, mistura de categorias, canal ou modelo). Um ciclo de 30 dias com os mesmos portões |
| **Parar ou hibernar** | pivotar **e** vermelho nas últimas três revisões **e** nenhuma hipótese testável dentro do orçamento; ou um gatilho imediato (5.3) | Parar de captar. Atender quem já está no app. Preservar dados e caixa. Reler em 30 dias |

Exemplos de ensaio com dados fictícios. Em todos, as semanas 5 e 6 atingiram 30 prestadores e o total de serviços pagos foi 20.

| Cuidado no piloto | Pedidos válidos · propostas qualificadas em até 2 h | Famílias elegíveis | Resultado |
|---|---|---|---|
| Fora por decisão registrada | 30 · 21 (70%) | Fora da avaliação | **Continuar** com 3 de 3 portões verdes |
| Incluído | 30 · 21 (70%) | 3 | **Continuar** com 4 de 4 portões verdes |
| Incluído | 30 · 21 (70%) | 2 | **Corrigir**, com 3 verdes e cerca de 67% da meta de G4 |
| Incluído | 30 · 21 (70%) | 1 | **Pivotar**, com 3 verdes e cerca de 33% da meta de G4 |
| Fora por decisão registrada | 29 · 21 (cerca de 72%) | Fora da avaliação | **Sem prova**, com menos de 30 pedidos válidos |
| Decisão de P11 ausente | 30 · 21 (70%) | Sem evidência | **Sem prova**, com escopo de G4 ainda indefinido |

### 5.2 Leitura de cada resultado

| Resultado | Quer dizer | Próxima decisão |
|---|---|---|
| G1 abaixo de 30 numa das semanas 5 ou 6 | Pouca agenda usada | Abaixo de 70% do ritmo por duas semanas: mudar a causa (canal ou categoria), não o esforço (O01, 13.1). Usar Q04b para ativar |
| G3 com 70% ou mais e 30 pedidos válidos | Liquidez suficiente no piloto | Continuar. Ver Q12 antes de recrutar |
| G3 entre 50% e 69% (faixa minha, `[proposta]`) | Proposta lenta | Acionar 5 prestadores em vez de 3, encurtar a janela de resposta, trocar quem responde devagar (O01, CP3) |
| G3 abaixo de 35% no CP3 | Demanda sem oferta (risco R8) | Reserva de 3 a 5 prestadores por categoria; recusar pedido fora do escopo (O01, risco R8) |
| G3 com menos de 30 pedidos válidos | Amostra pequena | "Sem prova": não decide. Acumule até o próximo CP |
| Alerta `freio` em Q12 | 8 ou mais aprovados e menos de 3 pedidos em 14 dias | Parar de recrutar naquela ocupação e distrito |
| Alerta `reposicao` em Q12 | Menos de 5 aprovados | Recrutar reposição (O01, D24) |
| Parcela paga no app caindo | Possível combinação por fora, ou pagamento que falha | Investigar antes de agir. Facilitar o link e o histórico; não adotar tática hostil (O01, 10.4) |
| Conversão do teste abaixo de 15% | O Pro não entrega o que promete | Revisar a entrega do Pro. Não baixar preço (DECISOES, seção 7) |
| Churn acima de 5% no mês | Pagantes saem | Revisar a entrega do Pro `[proposta]`. Não subir preço (DECISOES, D2) |
| Pagantes sobre aprovados abaixo de 3% depois de 90 dias com 100 ou mais grátis | Conversão fraca | Baixar o limite de propostas de 5 para 3 (DECISOES, D4). Se menos de 30% dos aprovados enviarem a primeira proposta, subir para 8 |
| Disputa da coorte de 10% ou mais | Problema de qualidade | Não ligar comissão (DECISOES, seção 4). Rever o caso a caso pelo procedimento de disputas (O07) |
| Alerta de dinheiro em aberto | Dinheiro fora do esperado | Pausar o fluxo afetado até entender a causa (O01, 13.4 item 2) |
| Violação de regra (meta zero) | Promessa, documento ou dinheiro fora do app | Registrar na planilha `incidentes`, corrigir o material, reler a regra (O01, 11.1) |
| Horas acima de 60 em duas semanas seguidas | Teto estourado | Corte da seção 13.5 do O01 |
| CAC sem meta | Custo ainda não medido | Calcular uma vez no D45 e fixar teto no memorando `[proposta]` |

### 5.3 Gatilhos imediatos (qualquer dia, O01, 13.4)

1. Incidente com dano físico ou conduta grave: suspender o prestador em `/admin/prestadores/:id` (motivo obrigatório) e pausar a linha. Avisar advogado e seguradora.
2. Divergência de dinheiro (cobrança em duplicidade, split divergente, valor errado): pausar o fluxo afetado.
3. Acesso indevido a documentos: plano de incidente ("L08" no O01: `docs/juridico/08-plano-de-resposta-a-incidentes.md`) `[CONDICIONAL: depende de parecer]`.
4. Notificação formal de conselho, autoridade ou órgão de defesa do consumidor: pausar a categoria envolvida e consultar o advogado `[CONDICIONAL: depende de parecer]`.
5. Gasto acima de 120% do orçamento do O01 (seção 14): congelar os gastos opcionais `[proposta]`.
6. Mais de 60 h por semana em duas semanas seguidas: corte de escopo.

---

## 6. O que o banco não vê

| Limite | Efeito | O que fazer |
|---|---|---|
| Trilha B (orçamento e cobrança pela conta do prestador) não tem pedido nem proposta no banco | G3 da trilha B não entra em Q03 | Planilha `pedidos` (O01, 11.2) |
| Datas de recebimento anteriores à migração podem estar vazias | Q01 e Q02 usam `received_at` ou, para o legado, `updated_at` | Quantificar e sinalizar a aproximação se afetar a janela |
| Orçamentos aceitos podem receber `completed_at` | A estrela Q01 ainda usa o pagamento como aproximação para orçamento | Para mobilidade usar atendimento com evento de conclusão do serviço |
| A data opcional `proposals.available_from` pode estar vazia | G3 ainda aproxima proposta qualificada | Conferir disponibilidade na amostra semanal (§2.2) |
| `providers.approved_at` registra a primeira aprovação | Q04/G1 ainda usa o status atual e Q11 considera registros de auditoria | Expor a aproximação para a série histórica |
| `subscription_status_history` guarda transições | Sem efeito: Q07 e Q08 (Pro) foram aposentadas em 21/12/2026 | Nenhuma |
| Incidente grave e "família com incidente aberto" | Não estão no banco | Planilha `incidentes` e `cuidado` |
| Contas e pagamentos de teste | As consultas filtram os `user id` em `contas_teste` e os pagamentos conciliados em `pagamentos_teste` | Registrar as contas controladas e o `payments.id` de cada cobrança de ensaio na planilha privada (O01, 11.3) |
| Feriados | O relógio do G3 não os desconta | Ajustar na planilha |
| Horas e gastos | Não estão no banco | Planilhas `horas` e `dinheiro` |

---

## 7. O que foi conferido

**Execução no banco local** (PostgreSQL 17.11, `127.0.0.1:54322`, base `postgres`):

- O arquivo inteiro rodou sem erro, com as variáveis padrão, dentro de `BEGIN READ ONLY ... ROLLBACK`. Na revisão de 08/11/2026 o banco tinha 0 pedidos, 0 atendimentos, 0 pagamentos e 0 assinaturas, mas 1 prestador aprovado de teste de integração ("QA Cuidadora", criado por outras frentes; o id muda entre execuções), 69 linhas de `audit_log` do dia 08/11 e os 96 bairros e 1.710 ocupações da semente. Por isso Q04b, Q05 e Q07 devolvem 1 onde a conta real seria 0: é o caso que `contas_teste` existe para excluir. O resto devolve zero ou linha vazia.
- Um `CREATE TABLE` dentro da transação de leitura falha ("cannot execute CREATE TABLE in a read-only transaction"). A proteção funciona.
- O banco local aplica todas as migrações do repositório neste branch, incluídas `booking_reminders`, `admin_settings_and_metrics` e `product_events` (migrações 20261023100000, 20261023200000 e 20261108100000). As consultas usam só tabelas criadas nas migrações 01 a 11.

**Teste lógico com dados sintéticos.** Copiei 21 tabelas para o schema temporário `kpi_fx` (com `LIKE`), inseri cerca de 190 linhas sintéticas (prestadores, pedidos, atendimentos, pagamentos, assinaturas, casas, plantões e auditoria), além de 96 bairros copiados da semente e rodei todo o `kpis.sql` dentro de uma transação terminada em `ROLLBACK`. Nenhuma tabela de `public` foi escrita. Os resultados batem com os valores que calculei à mão, com duas contas de teste excluídas `[incerto]`: não há script nem saída no repositório, o schema `kpi_fx` não existe mais no banco, e esta revisão não reproduziu o teste. O teste apontou uma falha, corrigida antes de fechar (Q04 contava eventos de atendimentos de conta de teste). Outras três correções saíram de revisão, antes do teste: a contagem de cadastros (Q05) não excluía contas de teste; a visão semanal do Cuidado (Q09) não excluía cuidadores de teste; e a coorte de disputas e o custo (Q10 e Q11) contavam pagamento reembolsado.

**Não conferido:**

- Desempenho com volume real. Não há dados reais.
- Os registros de auditoria que o webhook grava com o Asaas real (`subscription.status`, `payment.refund_failed`). Li o código de `asaas-webhook/handler.ts` e `subscriptions-manage/handler.ts`, mas não rodei contra o Asaas.
- Horário de verão e feriados (o relógio do G3 não desconta feriados).
- Saída em CSV com `psql --csv` (a linha `BEGIN` aparece no arquivo).
- psql anterior à versão 12 (o `--csv` do comando da seção 0 é da versão 12; o `\if` do arquivo, da 10). Conferido na documentação do PostgreSQL: `--csv` na nota da versão 12; `\if` na página do psql 10.

---

## 8. Pendências e lacunas

### 8.1 Correções incorporadas ao O01

1. O O01 §5.1 usa `booking_events.actor_id` e remete ao §2.3, item 1.
2. O O01 remete às exclusões do §2.3 em P1 e identifica contas de teste de ambas as partes em G1.
3. O O01 §11.1 restringe a parcela paga no app à origem `platform`.

### 8.2 Lacunas do produto

Os itens 1 a 6 foram corrigidos no código em 24/11/2026 (migrações `20261124100003` e `20261124100004`; `docs/DECISOES.md`, DD65 e DD66). Linhas anteriores à migração ficam sem as datas novas: não houve backfill.

1. Recebimento. O banco grava `payments.received_at` na primeira vez em que o pagamento fica pago. `kpis.sql` usa `updated_at` quando a data está ausente no legado.
2. Conclusão do orçamento. O prestador marca `quotes.completed_at` em `/pro/orcamentos` (`mark_quote_completed`), mantendo `status = accepted`. As consultas ainda usam o pagamento como aproximação.
3. Aprovação. `providers.approved_at` registra a primeira aprovação. As consultas ainda usam a situação atual.
4. Assinatura. `subscription_status_history` registra `from_status`, `to_status` e `changed_at`. As consultas de assinatura ainda leem o `audit_log`.
5. Disponibilidade. `proposals.available_from` é opcional. Q03 mantém a métrica geral de propostas e registra a disponibilidade estruturada em colunas próprias. A conferência do §2.2 cobre entrega e acordos registrados por outros meios.
6. Aviso de pedido do marketplace. O modelo `pedido_novo` e o gatilho `requests_60_notify_providers` foram adicionados em 24/11 e se somaram ao aviso de agendamento direto. A entrega em canal humano/externo exige configuração e prova de recebimento. [Migrações de métricas](../../supabase/migrations/20261124100003_metrics_data.sql) · [Aviso de novo pedido](../../supabase/migrations/20261124100004_new_request_notice.sql)
7. A migração de `product_events` e `admin_funnel_daily()` integra o conjunto implantado em 25/11 segundo O14. As consultas do concierge não usam esses eventos. Faltam evidências de medição em pedidos reais e instrumentação própria de mobilidade. [Migração](../../supabase/migrations/20261108100000_product_events.sql) · [Implantação](14-entrega-multiplataforma.md)
8. `ARQUITETURA.md` usa "fase" com sentido de construção, e o O01 com sentido de lançamento. Padronizar o termo.
9. A lista de contas de teste é uma planilha. Nenhuma consulta a acessa; se a planilha não for completa, as métricas saem infladas.

### 8.3 Pendências da conferência

- Confirmar com o plano estratégico privado os nomes e os limiares das fases 2 e 3 (seção 3).
- Rodar `kpis.sql` com dados reais no primeiro ensaio (O01, P10) e comparar a planilha com o banco (O01, 11.3, item 3).
- CSV: decidir se o `BEGIN` e o `ROLLBACK` devem sair da saída.

---

## 9. Experimento de mobilidade

Protocolo proposto, com limites a registrar antes da primeira atribuição real. G1–G4 medem o concierge com as definições da seção 2. O módulo terá um registro próprio de cada solicitação elegível, ainda a implementar. O G3 exclui cancelamentos e, por isso, seu denominador não serve para avaliar a oferta de transporte. [Operação O01](01-plano-de-45-dias-concierge.md) · [Roadmap O15](15-mobilidade-de-prestadores.md)

### População e comparação

- Registrar uma vez por solicitação real e única, antes da cotação ou da resposta do cliente, sua elegibilidade, data, microárea, ocupação aprovada, janela coberta, prestador disponível e alternativas viáveis. Excluir duplicatas, equipe/testes e simulações com motivo registrado. Pedidos que dependem inteiramente de transporte podem seguir pelo suporte dentro das autorizações e do orçamento. Medir esse grupo à parte, pois não dispõe de alternativa comparável.
- Onde ambas as opções forem viáveis, atribuir 1:1, aleatoriamente em blocos por categoria, área e janela, **oferta opcional do operador** ou **serviço com prestador próximo/deslocamento próprio**. Registrar atribuição, preço exibido e versão da proposta antes do aceite. No acompanhamento, usar o braço de origem inclusive para recusa, troca de meio, ausência, falha da reserva, cancelamento e falha de pagamento. Registrar desvios, sem atribuir a aceitação ao preço subsidiado a uma oferta a preço integral.
- Registrar o canal de entrada, origem aproximada, ticket, duração e primeira contratação elegível versus recorrência no serviço. Em ausência de randomização, parear solicitações comparáveis nas mesmas janelas e documentar diferenças de composição, seleção, demanda reprimida e incerteza. Uma decisão comercial exige evidência capaz de separar o efeito da oferta do perfil dos participantes.

### Registro e denominadores

A operação documenta uma linha por solicitação e registros vinculados por atendimento, trecho e tentativa. Guarda horários de eventos com fuso e agrega em `America/Sao_Paulo`. Restringe identificadores e comprovantes ao ambiente operacional. O painel publica agregados, valores ausentes e quantidade de observações por braço. Conciliação financeira usa recibos do operador e registros do PSP. O registro do atendimento confirma o serviço. A leitura pontual de localização do app não acompanha corrida ou produz prova de chegada. [Atendimentos](../../services/bookings.ts) · [Eventos no banco](../../supabase/migrations/20261019000005_bookings.sql) · [Geolocalização pontual](../../platform/geolocation.ts)

| Indicador | Cálculo e leitura |
|---|---|
| Aceitação e conversão | Aceites de mobilidade com preço e consentimentos ÷ ofertas de mobilidade efetivamente apresentadas; exibir também propostas apresentadas ÷ atribuídas. Serviços concluídos ÷ todas as solicitações elegíveis do braço, incluindo recusas e cancelamentos. |
| Pontualidade e perdas | Chegadas do profissional ao endereço dentro da janela aceita ÷ atendimentos confirmados com janela encerrada. Registrar separadamente atrasos, ausência, cancelamento após confirmação e chegada sem comprovação. Calcular cancelamentos por solicitante/causa ÷ elegíveis e corridas concluídas sem serviço ÷ corridas concluídas, mais o custo. |
| Contribuição e discrepância | Por braço, somar MC de todos os pedidos, perdas, suporte e ajustes de cancelamento e dividir pelo número de solicitações elegíveis, incluindo as de contribuição zero. Comparar a diferença oferta menos controle. Isolar recebimento e remuneração autorizados, custo e despesas variáveis de mobilidade por trecho, e final menos cotado em R$ e % quando cotação positiva. Expor adicionais autorizados, cobranças contestadas e autorizações excedidas. |
| Prestador e recompra | Renda líquida/h por profissional = (soma de repasses − soma de custos próprios) ÷ soma das horas de serviço, deslocamento de todos os trechos e espera. Apresentar mediana por braço, distribuição e cobertura de registro de tempo e custos. Para recompra, clientes com outro serviço concluído em 30 dias ÷ clientes únicos com primeiro serviço concluído e 30 dias completos de observação. |
| Capacidade e caixa | Minutos do coordenador e do fundador por elegível e por pedido, turnos cobertos e gasto com subsídio por solicitação e por pedido. Mostrar pico diário de caixa necessário, reserva de obrigações pendentes, exposição a estornos e prazos de efetivo desembolso e recebimento. Por par origem–destino e slot, contar elegíveis/concluídos e medir distância, duração, retorno/continuação, espera e concentração (% dos elegíveis no par mais frequente). |

A planilha apresenta MC do pedido sem assinatura rateada e resultado por coorte/mês com assinaturas efetivas. O processamento e os demais custos são apropriados uma vez. Recalcular o resultado com subsídio encerrado e validar com oferta a preço integral, pois elasticidade a preço não é conhecida. [Modelo financeiro O09](09-modelo-financeiro.md)

### Avanço e interrupção

| Decisão | Regra proposta e prova |
|---|---|
| Abrir M1 | Instrumento e canal do operador validados, responsabilidades e pagadores definidos, escala com titular e suplente até o último retorno, autorizações e conciliação testadas e caixa reservado. Arquivar evidência do ensaio por cenário no ambiente identificado e aprovações de operação. Habilitar monetização requer a sua permissão comercial específica. |
| Limitar exposição | Janela de quatro semanas, capacidade exploratória de 50–100 elegíveis. Encerrar inclusão ao atingir 100 ou o fim da janela. O limite proposto de **R$ 5.000** cobre todo o caixa incremental da operação M1, inclusive escala remunerada do coordenador e suplente, demais custos operacionais e obrigações futuras assumidas. O subsídio promocional está dentro desse teto, com **até R$ 10 por solicitação e R$ 300 no total**, e encerra ao consumir R$ 300 ou terminar a janela. Engenharia tem orçamento separado a aprovar; o PR documental não autoriza esses gastos. No caixa consolidado, atribuir cada desembolso uma vez à operação ou à engenharia e baixar a obrigação reservada ao pagá-la. Antes de reservar, somar desembolsos e obrigações pendentes (ida, retorno, adicionais autorizados, cancelamentos); se o próximo compromisso romper o teto, suspender novas reservas. Registrar desembolso e recebimento separadamente e honrar os compromissos assumidos. |
| Parar e recuperar | Um acesso indevido a localização, reserva/cobrança duplicada, despesa sem autorização ou liberação indevida de repasse suspende novas reservas na rota afetada, com bloqueio mais amplo se a abrangência for desconhecida. Se faltar cobertura humana para a janela ou o último retorno, suspender imediatamente novas reservas e acionar a contingência para os compromissos em curso. Manter reservado o custo ainda incerto até a reconciliação. Nomear responsável, atender viagens em curso, conciliar e testar a correção antes de reabrir. [Runbook](../RUNBOOKS.md) |
| Encerrar o piloto operacional | Todas as solicitações incluídas têm desfecho ou acompanhamento identificado, todos os trechos e obrigações têm custo/estado reconciliado para o fechamento financeiro e restam zero incidentes críticos abertos. Relatar quantidade real e lacunas mesmo abaixo de 50. Em cada revisão semanal observar pontualidade ≥90% e queda máxima de 5 pontos percentuais frente ao controle, renda/h mediana ≥95% da mediana de controle e suporte médio ≤15 min por elegível. Desvio requer revisão da escala/área e congela expansão. Dado ausente ou controle sem observações deixa o indicador inconclusivo. |
| Demonstrar benefício econômico e expandir | Usar braço comparável, horizonte completo de ajustes e recompra, contribuição incremental por elegível com limite inferior do IC de 95% acima de R$ 0 a preço sustentável, guardas de qualidade/renda/suporte cumpridas e caixa compatível. Para comercializar margem de transporte, exigir também autorização e margem de mobilidade positiva após custos e sem subsídio permanente. Publicar motivos de divergências e cobertura da amostra. Se o intervalo incluir zero ou a seleção impedir atribuição confiável, manter ou encerrar o escopo limitado e indicar a próxima evidência necessária. |

Os 50–100 elegíveis dimensionam o trabalho inicial. Para a etapa confirmatória, pré-registrar a diferença mínima economicamente relevante em R$ por elegível e em conversão. Para contribuição, com alocação equilibrada, usar aproximadamente `2 × (1,96 + 0,84)² × variância / efeito²` observações por braço com variância estimada no piloto. Para conversão, uma hipótese ilustrativa de 60% para 70%, teste bilateral de 5% e poder de 80%, exige cerca de **356 por braço** antes de perdas. Escolher o maior tamanho necessário, ajustar para repetição de clientes/prestadores, perdas e escassez por estrato; estimar intervalos respeitando essa dependência. Recompras ainda sem 30 dias de observação aguardam fechamento.

---

## Apêndice. Parâmetros de `kpis.sql`

| Variável | Padrão | Uso |
|---|---|---|
| `desde` | `2026-11-09` (D1) | início do período de medição |
| `ate` | `2026-12-23` (D45) | último dia incluído |
| `janela_g3` | `2026-11-30` (D22) | início da janela de G3 |
| `semana_ref` | `2026-11-23` | segunda da semana da lista de ativação (Q04b) |
| `contas_teste` | `{}` | array de `user id` das contas de teste |
| `pagamentos_teste` | `{}` | array de `payments.id` dos pagamentos de ensaio conciliados |

Consultas: Q01 estrela; Q02 G2; Q03 G3 e liquidez; Q03b demanda fora do escopo; Q04 G1; Q04b lista de ativação (privada); Q05 funil; Q06 parcela paga no app; Q07 e Q08 aposentadas (Pro); Q09 Cuidado (G4 e plantões); Q10 disputas e alertas; Q11 custo (denominadores); Q12 cobertura e freio; Q14 placar da célula; Q15 portão de distrito por semana; Q16 portão de cidade e país. Q13 é só texto: horas, gastos e a lista de contas de teste estão fora do banco.

## Rede direta

Pré-registrar mercado, categoria, corredor de origem e destino, janela, preço, atribuição, hipótese, desfechos e duração antes da oferta. Em serviços comparáveis, sortear oferta de transporte versus alternativas viáveis e medir por intenção de oferta. Em avulsas, registrar solicitações antes da cotação, incluindo desistências e falta de motorista. O painel administrativo registra referência idempotente, grupo comparável e braço original; a operação concilia valores da solicitação inteira, custos de cancelamento e minutos de suporte antes de fechar. O painel conserva desfechos em aberto e exibe contribuição por elegível somente após fechamento do grupo. Analisar recompra aos 30 dias e renda por hora com observações de distância e tempo efetivos. Comparações observacionais exigem declaração de seleção, estratificação e limites de inferência.

| Decisão | Evidência exigida |
|---|---|
| Abrir campo | Habilitação jurídica, empresa e motoristas aptos, seguro, PSP, turno titular/suplente e origem/destino autorizados. Medir tempo até aceite e até embarque. Fixar piso líquido por hora **online** do motorista com renda local e custos do veículo antes da primeira oferta. Registrar versão e valor no protocolo. |
| Limitar gasto | Proposta de até R$ 5.000 brutos em quatro semanas (autorização corrente R$ 0), incluindo equipe e compromissos futuros. O banco reserva o total dos trechos dentro do turno antes do despacho. Finanças inclui gastos externos previamente assumidos ao abrir o orçamento. Nenhum subsídio permanente. Promoção limitada a R$ 10 por solicitação e R$ 300 no total, dentro do teto e somente com aprovação específica. |
| Encerrar inclusões | Quatro semanas, até 100 elegíveis; 50–100 servem ao planejamento. Suspender em falta de cobertura, incidente crítico de segurança/privacidade/dinheiro ou risco de exceder o caixa. Honrar e conciliar obrigações abertas. |
| Encerrar operacionalmente | Todas as inclusões têm desfecho e todas as obrigações têm recibo ou resolução documentada. Zero incidente crítico aberto. Por mercado e por braço, reportar aceitação ao preço, conversão, pontualidade, cancelamentos, trajeto sem serviço, margem, renda/hora, tempo sem passageiro, divergência de preço, subsídio, suporte, caixa e concentração. |
| Demonstrar benefício | Em serviços, pontualidade ≥90%, queda máxima de 5 p.p. sobre controle, renda/h mediana ≥95% do controle e suporte médio ≤15 min por elegível. Em avulsas exigir piso do motorista e margem positiva a preço integral. Expandir sob contribuição incremental sustentável, limite inferior de IC95% positivo, caixa e escala suficientes. Reestimar amostra com variância do piloto, efeito mínimo e repetição de usuários. Com dados inconclusivos, manter o corredor limitado e apontar a evidência faltante. |

[Definições e abas econômicas](09-modelo-financeiro.md) · [Roadmap e denominadores](16-rede-propria-de-motoristas.md)

Para repetir a conferência, abrir `/admin/corridas/piloto`, incluir a referência da solicitação antes de apresentar preço e conservar o grupo atribuído. O encerramento usa contribuição gerencial conciliada em reais, minutos da equipe e conclusão do serviço ou da avulsa. Origem, destino, equipamento e renda ficam nos instrumentos de operação com acesso autorizado; o campo de grupo deve conter apenas categoria, corredor e janela agregados. A randomização distribui com probabilidade de 50% em cada inclusão de serviços. Relatar o balanço e a incerteza dentro dos estratos. Em amostra pequena, a divisão pode ser desigual.

Para o fechamento, usar os resultados da janela aprovada. A janela reúne todas as inclusões do grupo desde o início até o fim da vigência, mesmo quando atravessa a virada do mês. O histórico mensal fica disponível para conferência.

O [ensaio concorrente de inclusão](../../scripts/test-ride-payment-races.mjs) parte de 99 solicitações na janela fictícia em banco descartável. Uma inclusão de serviços e uma de corrida avulsa disputam a última vaga. A janela chega a 100, a inclusão concorrente é recusada, e o reenvio da vencedora preserva o braço e o total. Uma inclusão histórica e outra de simulação ficam fora do denominador da janela.

### Recompra no ensaio da janela

O ensaio de 28 dias faz um corte de observação no dia 35. Cada cliente entra uma vez, a partir do primeiro serviço concluído no grupo. Entre os clientes com 30 dias completos desde esse serviço, a recompra conta quando há outro serviço concluído até o D+30. Os clientes com janela aberta aparecem em uma contagem própria. Sem clientes com janela completa, a taxa fica sem valor.

| Braço fictício | Clientes com janela completa | Clientes ainda em observação | Clientes com recompra | Taxa entre clientes com janela completa |
|---|---:|---:|---:|---:|
| Oferta | 17 | 4 | 6 | 35,29% |
| Comparação | 17 | 3 | 5 | 29,41% |

Os cenários exercitam registro repetido, recompra no D+30, conclusão depois do prazo e ausência de denominador. A decisão simulada permanece encerrar a janela sem expandir, com sete clientes ainda em observação e intervalo da contribuição incremental incluindo zero. A apuração de campo exige datas de conclusão e o vínculo de cada cliente com o grupo original na base autorizada. [Ensaio reproduzível](../../scripts/rehearse-mobility-o08.mjs) · [GUI-136](https://linear.app/guilherme-capel/issue/GUI-136/medir-piloto-de-mobilidade-e-decidir-expansao)

## Piloto de IA

Protocolo proposto para a fase A de [O20](20-roadmap-ia.md). Operações e Dados selecionam uma região e até duas categorias após observar demanda, prestadores elegíveis e disponibilidade por horário. Recrutar também profissionais com carteira própria. Congelar proporção de alocação, janela, critérios de inclusão, tamanho mínimo e guardas antes de expor. Começar na web autenticada. A análise de carteira própria e a do marketplace usam denominadores distintos. Cuidado segue os portões de sua linha. Os portões de transporte se aplicam quando a jornada inclui transporte.

### Eventos, denominadores e fontes

Os nomes são propostos para instrumentação em IA-00. Vincular coorte, versão e IDs opacos de fluxo/tarefa. Contar uma vez por entidade e conservar as tentativas faturadas. Atribuir uma tarefa ao recorte do início; manter falhas, retorno ao manual e recusas no grupo original. Separar homologação e testes de tráfego real. Dados incompletos, janela não encerrada ou denominador zero são reportados com contagens e motivo.

| Indicador | Evento, denominador e regra | Fonte |
|---|---|---|
| Conclusão e abandono do pedido | `request_published` válido / `request_started` distintos. Abandono em 24h = inícios sem pedido publicado em 24h, sobre inícios com janela completa. | Evento de início com ID de rascunho e pedido confirmado no banco |
| Tempo para pedido válido | Mediana e p90 de início até primeira publicação válida, entre concluídos. Exibir o total iniciado e o abandono junto da distribuição. | Relógio de eventos e criação confirmada pelo servidor |
| Esclarecimentos | Pedidos com `clarification_requested` por profissional / pedidos entregues a prestador, em até 7 dias. Contar esclarecimentos após publicação, separados das perguntas do assistente. | Evento do produto ou classificação operacional com amostra auditada |
| Tempo para orçamento | Mediana e p90 de `quote_started` a `quote_validated`, entre propostas válidas. Exibir válidas / iniciadas em paralelo. | Eventos do rascunho e validação de proposta no servidor |
| Uso e edição de sugestões | Inícios com `assist_shown` / inícios elegíveis. `assist_applied` / sugestões exibidas e `assist_edited` / sugestões aplicadas, por ID e campo, sem armazenar texto. Contar sugestões rejeitadas explícitas e desfechos do formulário. | Eventos de UI e metadados de chamada no servidor |
| Propostas compartilhadas e aceitas | `quote_shared` / propostas válidas. `quote_accepted` / compartilhadas com janela completa de 14 dias. Distinguir ação de copiar/compartilhar link de entrega externa confirmada quando observável. | Evento do produto e estado canônico da proposta |
| Contratação e conclusão | `booking_confirmed` / pedidos válidos em até 14 dias. `service_completed` / contratações com janela de 30 dias após confirmação. Publicar também concluídos / pedidos válidos. Na carteira, usar propostas válidas como entrada e classificar desfechos externos sem confirmação como desconhecidos. | Estados versionados do atendimento e registros operacionais autorizados |
| Cancelamentos e reclamações | Contratações canceladas / contratações na mesma janela de 30 dias. Contratações com reclamação em até 30 dias / contratações, deduplicando chamados. | Estado do atendimento e fila de suporte |
| Retenção do profissional | Profissionais da coorte inicial com atividade de trabalho (proposta válida ou atendimento confirmado) nos dias 22–28 / profissionais com essa atividade nos primeiros 7 dias e janela completa. | Eventos e estados Pro, por origem das propostas |
| IA por tarefa e por serviço concluído | Soma dos custos das tentativas faturadas / tarefas iniciadas; a mesma soma / serviços concluídos da coorte, incluindo gasto em tarefas sem conclusão. Exibir tokens, custo não atribuído, p95 de latência e erros/rejeições por tentativa. | Telemetria IA-00, conciliação da API e estados de atendimento |
| Margem incremental | Diferença entre grupos na contribuição por participante elegível alocado, com contagem e intervalo. Usar receitas e custos incrementais da mesma janela e recorte. | [O09](09-modelo-financeiro.md#cenários-de-ia), financeiro e fila de suporte |

Para IA-03 a IA-08, cada cartão de O20 define as métricas próprias. Antes de liberar, ampliar o protocolo com evento, fonte, janela, denominador e guarda de cada incremento. Conservar acesso limitado aos eventos brutos e usar agregados para o relatório.

### Portões de liberação e pausa

1. **Técnico.** Em ambiente autorizado, executar a jornada normal com OTP, papéis e isolamento entre contas, catálogo e proposta válidos, inclusive cliente próprio. Cobrir com zero falhas críticas observadas os cenários de exposição indevida, invenção de fato ou preço material, envio indevido e bloqueio do fluxo manual. Conferir Anthropic real com dados sintéticos ou autorizados, atribuição de todas as tentativas no ensaio (inclusive falhas), conciliação do consumo e controles de cota. Publicação em ambiente aprovado começa com exposição fechada. Registrar versão e comprovar desligamento no servidor, continuidade manual e recuperação.
2. **Usabilidade.** Observar 5–8 participantes por perfil relevante, incluindo profissional com carteira própria. Cada participante tenta a tarefa sem instrução sobre a interface. Corrigir impedimentos para revisar, corrigir e compartilhar e repetir os casos afetados. Registrar tempo, correções e dificuldades. Essa amostra serve para encontrar barreiras. Ganhos pequenos de contratação exigem outra amostra.
3. **Operação e resultado comercial.** Operações registra oferta, escala de suporte, autorização de custo e revisão de privacidade. Abrir primeiro a coorte nomeada e revisar dados semanalmente. Ampliar com critérios de qualidade e teto registrados. Quando houver volume, sortear o acesso antes da oferta, estratificando por categoria e origem. Usar alocação por conta e por profissional quando houver contaminação entre pedidos, analisar pelo grupo sorteado e preservar as recusas no denominador. Fixar métrica primária (concluídos por pedido válido, acompanhada de concluídos por início alocado), efeito mínimo útil, tamanho de amostra, janela e guardas a partir da linha de base. Com volume insuficiente, registrar contagens, intervalos e limitações. A decisão comercial exige resultado e margem com evidência própria.
4. **Pausa.** Interromper a função afetada no servidor ao atingir o teto autorizado, em incidente de privacidade, preço/compromisso indevido ou perda do caminho manual. Para latência, erro, qualidade e reclamações, Produto e Operações congelam limites a partir da medição em homologação antes da abertura. Pausar a expansão ou voltar ao manual quando uma guarda falhar, preservar rascunhos, registrar causa e repetir o aceite pertinente antes de reabrir.

### Roteiro de aceite da fase A

Em 29/11/2026, uma consulta agregada ao Supabase de produção retornou **0 prestadores aprovados que aceitam pedidos do marketplace e 0 pedidos registrados**. Operações ainda precisa confirmar oferta e demanda para selecionar uma região e até duas categorias. O orçamento para clientes próprios pode ser avaliado separadamente com profissionais recrutados para essa jornada.

| Caso | Execução com contas de teste | Evidência esperada |
|---|---|---|
| Pedido e proposta | Cliente entra por OTP, descreve um serviço, corrige categoria ou descrição e confirma. Prestador elegível abre o pedido, revisa escopo e preço e compartilha. Cliente abre a proposta autenticada. | Pedido só após confirmação, categoria vigente, preço revisado e vínculo com o pedido. Outra conta fica sem acesso. |
| Carteira própria | Profissional parte de uma demanda de outro canal, revisa itens e preço e confirma o compartilhamento. Um visitante abre o link de teste e aceita o total exibido. | Link fechado enquanto rascunho, total do servidor, aceite válido e isolamento da carteira. |
| Continuidade | QA testa recusa, resumo inválido, expiração de coorte, limite e desligamento de cada função enquanto há um rascunho. | Tentativas faturadas conciliadas, rascunho preservado, conclusão manual possível e propostas compartilhadas ainda acessíveis. |
| Usabilidade | Produto observa 5–8 participantes por perfil aplicável nas duas jornadas, registra primeira conclusão, tempo, correções e obstáculos e repete os casos corrigidos. | Registro por tarefa e perfil, sem dados pessoais, com impedimentos resolvidos antes de expor a coorte. |

Registrar data, ambiente, SHA, caso, resultado, custo quando aplicável e link da evidência. Antes de qualquer exposição, Operações confirma elegibilidade e horários por categoria nos dados vigentes e valida cobertura com prestadores. Produto e Dados congelam janela, guardas e plano de análise conforme os portões acima.
