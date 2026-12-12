# O16 · Rede própria de motoristas

Decisão de 27/11/2026. O WorkEasy cadastra motoristas e intermedeia corridas em veículos deles. O passageiro pode pedir uma corrida avulsa ou agendada. Um prestador pode aceitar transporte opcional para viabilizar um serviço da plataforma. O orçamento do serviço, o consentimento para viajar e a autorização do pagador de cada trecho são atos independentes. O cliente pode manter o atendimento com profissional próximo ou deslocamento próprio.

## Roadmap do produto

Revisão de escopo de **29/11/2026**. O16 é a entrada do planejamento do produto e mantém o backlog da rede direta. O [backlog de IA O20](20-roadmap-ia.md) passa a registrar os cartões IA-00 a IA-08, seus aceites, responsáveis, esforço, dependências e evidências. O17 mantém o inventário de mobilidade, O18 registra atos externos e O19 registra o fechamento de engenharia da revisão. O08 é a fonte dos portões e métricas. O09 é a fonte das premissas econômicas. DECISÕES registra políticas de produto e arquitetura, e a documentação técnica descreve contratos atuais.

A primeira prioridade de IA é **IA-00, IA-01 e IA-02.1**. Medir e validar as integrações, entregar do pedido assistido ao orçamento revisado e compartilhado e incluir uma proposta para cliente próprio no primeiro ensaio. A fase seguinte aprofunda carteira e busca. Áudio, fotos e suporte dependem de necessidade observada. Agenda, logística e projetos entram conforme uso e maturidade dos fluxos. Cuidado tem critérios próprios. Aplicar os portões de transporte apenas aos fluxos que usam transporte. [Sequência e caminho crítico](20-roadmap-ia.md#sequência-e-caminho-crítico)

### Progresso comparável

A referência anterior à ampliação é [`main` em `ba00105`](https://github.com/drguilhermecapel/Work-Easy/tree/ba00105076906ca94750726d564585bf8d2d23bd). Ela compreende o concierge, a estratégia de operador contratado (O15/D13), a rede direta (O16/D14) e a paridade de mobilidade O17–O19. O [PR #73](https://github.com/drguilhermecapel/Work-Easy/pull/73) registrou a linha de base de produção. As [PRs #74](https://github.com/drguilhermecapel/Work-Easy/pull/74) e [#78](https://github.com/drguilhermecapel/Work-Easy/pull/78) registram incrementos de engenharia e provas de ensaio. A inspeção do GitHub encontrou a [issue #61](https://github.com/drguilhermecapel/Work-Easy/issues/61) aberta e nenhuma PR aberta ou milestone retornada na consulta de 29/11.

| Escopo | Critérios e pesos | Valor comparável disponível |
|---|---|---|
| Concierge | G1 a G4, um ponto cada. Usar denominador 3 se G4 for excluído conforme O08. | Campo não aferido na linha de base de O15. |
| O15/D13 | M0 a M3 com 15/30/35/20 pontos por etapa integral. M4 condicional fora do denominador. | 0/100 no último fechamento registrado em O15. |
| O16/D14 | M0 a M4 com 10/20/35/25/10 pontos, por aceite integral da etapa. | 20/100 na revisão histórica de O16, com M1 aceito no ensaio. |
| O17 v1 | 47 critérios com crédito integral por cartão aceito, distribuídos em seis etapas. Pesos 20/20/20/15/10/15. | Em 03/12/2026, 0 de 47 IDs com aceite técnico registrado e 0 de 100 pontos no placar de produção. O19 registra o progresso de engenharia e O21 registra a conferência do placar. |
| O20 v1 · IA | A 60, B 20, C 10, D 10 pontos. Dentro de cada fase, dividir o peso igualmente pelos cartões de incremento elegíveis. A = IA-00 (inclui a preparação do piloto), IA-01 e IA-02.1. B = IA-02.2 e IA-03. C = IA-04 e IA-05. D = IA-06 e IA-07. IA-08 tem placar próprio de um aceite integral quando a linha abrir o escopo. | 0/100 incrementos técnicos integralmente aceitos no novo escopo. Há código parcial anterior, inventariado em O20. Homologação, implantação por versão, ativação e resultado têm registros próprios. |

Calcular O20 somando as parcelas das fases com precisão total antes de arredondar. Cada cartão ganha crédito integral após aceite técnico do incremento, com critérios aprovados e evidência por SHA e ambiente. Controles compartilhados pontuam em IA-00. A preparação do piloto e a revisão de que o incremento pode ser publicado integram o aceite técnico. Publicação em produção, exposição da coorte, uso de campo e ganho comercial são acompanhados à parte. Planejamento registrado não acrescenta crédito técnico.

O progresso global do produto, tanto **no escopo anterior** quanto **no ampliado**, permanece **não calculado**. Faltam inventário ponderado para os serviços em geral, matriz consolidada de aceites e regra aprovada de agregação entre frentes. Os percentuais publicados mantêm seus denominadores históricos. A inclusão de entregas pendentes pode reduzir um futuro percentual agregado ao aumentar seu denominador, com o mesmo trabalho já aceito. Não somar percentuais de mobilidade, do concierge e de IA.

### Conferência de encerramento em 03/12/2026

O projeto Work Easy no Linear tem 43 cartões, três em `Done` (GUI-112, GUI-119 e GUI-154) e seis marcos em aberto. A reabertura automática de um PR vinculado foi comprovada no cartão de ensaio. A revisão semanal por agente está agendada para as sextas-feiras pela manhã, no horário de Brasília. A primeira execução está prevista para 4/12/2026 e seu resultado deve ser registrado no [GUI-142](https://linear.app/guilherme-capel/issue/GUI-142/validar-reabertura-por-evento-e-agendar-a-revisao-do-work-easy). [Projeto no Linear](https://linear.app/guilherme-capel/project/work-easy-2d28a9e1a492)

| Frente | Evidência conferida | Aceite que falta |
|---|---|---|
| Semana 0 e concierge de 45 dias | O monitor público identifica a revisão `57ceed1`. A instrumentação do funil e o painel de D45 têm ensaios com dados fictícios. | Fechar os portões de partida de O01, comprovar a jornada controlada e declarar D1. Em D45, decidir com as métricas e os mínimos de O08 na coorte real. [O01](01-plano-de-45-dias-concierge.md) · [O08](08-metricas-e-portoes.md) |
| Transporte vinculado por operador contratado, O15/D13 | O plano e o diagnóstico registram a alternativa de contratar um operador para o deslocamento de prestadores. | Demonstrar demanda, contrato permissivo, preço e conciliação no arranjo do operador antes de oferecer corridas. [O15](15-mobilidade-de-prestadores.md) |
| Rede direta e paridade, O16–O19 | A1–A9 encerrados em simulação. As jornadas de corrida avulsa e vinculada chegaram ao recibo após Pix fictício conciliado. O21 identifica código, regressão e evidência de campo para os 47 critérios O17. | Registrar corredor e janela, credenciamento, apólice, contratos, PSP, Android e iPhone físicos, plantão, teto e revisão dupla. Homologar a primeira corrida real e conciliar por trecho e pagador. [O18](18-pacote-de-ativacao.md) · [O21](21-verificacao-mobilidade.md) · [Ensaio A1–A9](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46933326096/job/143648062495) |
| Piloto econômico de mobilidade | Na janela fictícia de 28 dias, a análise de 72 elegíveis levou à decisão simulada de encerrar sem expandir. | Validar o protocolo e os limites antes da primeira oferta, medir a janela real e registrar a decisão de expansão por praça e modalidade. [O08](08-metricas-e-portoes.md#rede-direta) · [GUI-136](https://linear.app/guilherme-capel/issue/GUI-136/medir-piloto-de-mobilidade-e-decidir-expansao) |
| IA, O20 | A fase A está implantada na revisão web `57ceed1`, com zero contas vigentes na última leitura hospedada. O20 registra os ensaios dos incrementos posteriores. | Conciliar o consumo com o fornecedor e comprovar sessão, fluxos e oferta com a coorte autorizada. Cada fase e a linha Cuidado têm critérios próprios de aceite. [O20](20-roadmap-ia.md) |
| Distribuição, Cuidado e expansão | Há builds candidatos por canal e ensaios com emuladores e simuladores. Os estudos de fase 4 cobrem B2B, seguro, antecipação e novas cidades. | Homologar a distribuição assinada nos canais alvo, cumprir P11 e as condições de abertura de Cuidado, e comprovar demanda, conformidade e viabilidade antes de abrir novas frentes comerciais. [O14](14-entrega-multiplataforma.md) · [O06](06-manual-do-cuidado.md) · [Estudos da fase 4](../pesquisa/fase4/) |

A publicação do Supabase em `eb74e3a` ainda aguardava revisão do ambiente `production`. O marcador público web identificou `57ceed1`. Os critérios de campo, a prontidão comercial e os denominadores da tabela anterior conservam suas próprias evidências. [Publicação Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46974388485) · [Marcador web](https://workeasy.ia.br/.well-known/workeasy-release.json)

## Onde consultar

| Decisão | Fonte principal |
|---|---|
| Ampliação para paridade mundial, aplicativo único e primeira praça | [O17 · Matriz por jornada, mercado e evidência](17-paridade-funcional-de-mobilidade.md) |
| Atos externos, ensaio em aparelhos e primeira corrida real do primeiro turno | [O18 · Pacote de ativação](18-pacote-de-ativacao.md) |
| Regra de 10%, transição do Pro, categorias e vigência | [D14 e portões financeiros de serviços](../DECISOES.md) |
| Preço próprio, referência Uber/99, sensibilidade, renda e caixa | [O09](09-modelo-financeiro.md) e [planilha](09-modelo-financeiro.xlsx) |
| Capacidades, autorizações, estados, dados e integrações | [Arquitetura](../ARQUITETURA.md#rede-direta-de-motoristas) |
| Homologação e processamento financeiro das corridas | [Ambiente de testes Asaas](../arquitetura/asaas-sandbox-corridas.md) e [Pix, split e reconciliação em produção](../arquitetura/asaas-producao-corridas.md) |
| Escala e adesão por corredor | [Operação concierge](01-plano-de-45-dias-concierge.md#rede-direta) |
| Experimento e limites | [Portões da rede direta](08-metricas-e-portoes.md#rede-direta) |
| Exceções, controles e recuperação | [Runbook](../RUNBOOKS.md#rede-direta-de-motoristas) |
| Habilitação da empresa e do motorista, termos, recibo, guarda e fiscalização | [Matriz jurídica](../juridico/13-rede-direta-de-motoristas.md) e [minutas de consulta](../juridico/14-minutas-rede-direta.md) |
| Estratégia anterior e medição conciliada | [Transporte contratado](15-mobilidade-de-prestadores.md) e [evidências de campo](15-evidencias-m0.md) |
| Outros aplicativos de corrida ao lado da rede WorkEasy (proposta D17, desligada) | [O22 · Central de Mobilidade](22-central-de-mobilidade.md) |

## Auditoria e escolhas do produto

A base de desenvolvimento foi a main `92b86109a730eaf33271db866d3558932fdb0822`, consultada em 27/11/2026. PRs 45 e 46 integraram D13, O15 e o diagnóstico. A implementação principal é React/Vite, Capacitor e Supabase em apps/web. O registro de implantação do backend de serviços e os ensaios de pré-release têm escopo por canal. O resultado histórico da verificação de Pages, autenticação no domínio público e as pendências de aparelhos físicos constam de O14. A leitura de localização do Cuidado mede um ponto. O novo compartilhamento precisa de sessão do motorista, autorização no servidor e ensaio físico específico. [Commit](https://github.com/drguilhermecapel/Work-Easy/commit/92b86109a730eaf33271db866d3558932fdb0822) · [O14](14-entrega-multiplataforma.md)

Banco e funil do concierge registraram zero pedidos e zero prestadores candidatos aptos. Não há amostra observada de corridas públicas, preço por km local ou teste de recompra. Limpeza, montagem e manutenção leve são hipóteses de recrutamento. Selecionar área e ocupação a partir de solicitações reais, origem e disponibilidade do profissional, ticket, duração e equipamentos transportáveis. Para a rede pública, verificar também aproximação vazia, disponibilidade de retorno e cobertura em cada faixa horária.

| Arranjo | Critério econômico e escolha |
|---|---|
| Motoristas parceiros cadastrados diretamente | Modelo escolhido em D14 para atender público e prestadores. A WorkEasy assume custos de seleção, conformidade, despacho, atendimento e incidentes. Publicar apenas regiões e horários com cobertura observada. |
| Operador existente por trecho | Alternativa de contingência mediante instrumento permissivo e autorização para aquele custo. O benchmark público da Uber/99 não dá acesso a veículos ou a dados comerciais. |
| Capacidade dedicada de terceiro | Comparar valor do turno, espera, quilômetros vazios, seguro e disponibilidade por sentido com o custo integral do despacho próprio. |
| Veículos da WorkEasy | Em M4, avaliar financiamento, seguro, condutor, manutenção, garagem, depreciação e utilização com dados de campo; investimento exige orçamento específico. |

## Backlog e aceite

A referência de R$ 800 por dia-pessoa serve à estimativa de engenharia. Contrato, credenciamento, seguros, homologações de terceiros, aprovação de loja e observação em campo têm calendário próprio. A definição de pronto de todo cartão inclui revisão de código/documento, prova do aceite no ambiente indicado, registro do SHA/execução e indicação das dependências abertas. Nenhuma simulação entra como viagem comercial.

| ID e prioridade | Problema e resultado | Dependências e responsável | Aceite e evidência que encerra o cartão |
|---|---|---|---|
| REDE-01 · M0/P0 · 4–8 d (R$ 3,2–6,4 mil) | A estratégia anterior considerava a rede apenas condicional. Publicar D14 e modelo para os dois mercados. | Produto, Finanças e Jurídico. Base de O15 e consulta municipal. | Documentos e XLSX conciliados, origens medidas, respostas e evidência do enquadramento registradas. PR sozinho conclui a parte documental. |
| REDE-02 · M1/P0 | Cadastro único precisa aceitar motorista e veículo habilitados. | Identidade atual, REDE-01. Engenharia e Operações. | Pessoa pode manter perfil de cliente ou prestador. Motorista pendente, veículo vencido ou revisor da própria ficha ficam bloqueados. Prova por usuário e por papel. |
| REDE-03 · M1/P0 | Passageiro público e prestador precisam solicitar e comparar preços. | 01/02. Produto e Engenharia. M1 total 15–25 d (R$ 12–20 mil). | Testar imediata e agendada, consentimento por pagador, ida/volta, recusa mantendo atendimento, expiração e repetição idempotente. |
| REDE-04 · M2/P0 | Respostas concorrentes ou timeout podem duplicar viagem, posição ou despacho. | 02/03. Engenharia mobile e backend. | Duas sessões concorrentes, conflito com agenda, perda de internet, tela bloqueada, sinal antigo, recusa, indisponibilidade e encerramento do GPS. Logs minimizados e prova física nos dois sistemas. |
| REDE-05 · M2/P0 | Comissão de serviço, dinheiro da viagem e documentos precisam fechar separadamente. | 01/03, jurídico e PSP. Financeiro e Engenharia. M2 total 35–60 d (R$ 28–48 mil). | Verificar primeiro/recorrente, D6, carteira própria, centavos por trecho, parcial/estorno/disputa e cancelamento depois de embarcar. Conferir caixa, repasse e recibo por ID; homologação própria do PSP. |
| REDE-06 · M3/P0 | A operação deve cobrir os dois sentidos sem depender da atividade clínica do fundador. | 04/05, orçamento, seguro, habilitações, caixa e escala. Coordenação e suplente. | Plantão completo até o retorno, ensaio de falta de veículo, marcação de chegada, auditoria de acesso e conciliação diária. Declaração de abertura distinta do deploy. |
| REDE-07 · M3/P0 | A adesão ao preço e o efeito econômico ainda são desconhecidos. | 01–06 e prazo de observação. Dados e Finanças. M3 engenharia 8–15 d (R$ 6,4–12 mil) mais operação. | Sorteio antes de ofertar, recusas no denominador, desfechos completos por mercado e intervalo de incerteza. Emitir parecer operacional e decisão econômica separadamente. |
| REDE-08 · M4/P1 | Expandir com pouca oferta reduz a renda/hora e a pontualidade. | 06/07 e margem incremental sustentável. Produto e Operações. 5–12 d (R$ 4–9,6 mil). | Estudo de capacidade por origem, sentido e hora; comparar custo marginal de expansão e fixos da frota. Abrir um corredor por decisão registrada e com critério de recuo. |

## Registro dos marcos

A escala do concierge conserva G1–G4, um ponto cada, ou três quando a exclusão de G4 estiver documentada em O08. D13 conserva M0–M3 com pesos 15/30/35/20 e **0/100 etapas encerradas** na última medição; documentos e testes têm evidência própria. O estudo condicional de M4 daquele modelo fica fora desse denominador. A rede direta usa 10/20/35/25/10 pontos para M0–M4. Pontuar ao cumprir todos os aceites de uma etapa, inclusive evidência externa quando exigida. No início desta branch, o novo placar era **0/100**. Na revisão desta branch, M1 atende os aceites técnicos de cadastro, cotação, recusa, autorizações por trecho e isolamento entre corrida e atendimento, com identidades de ensaio. O placar da branch é **20/100** (M0 0/10, M1 20/20, M2 0/35, M3 0/25, M4 0/10). M0 aguarda evidência municipal e de campo. M2 aguarda homologação financeira e ensaio com aparelhos físicos. M3 e M4 dependem dos resultados de operação. Os testes de software não acrescentam solicitações ao denominador do piloto.

A branch e o PR registram a implementação e as verificações de software. A decisão de encaminhar minutas, o deferimento de credenciamento, a aprovação individual, a homologação de PSP, a publicação, a primeira corrida real, o encerramento do piloto e a demonstração de benefício devem receber datas e fontes próprias. O orçamento autorizado nesta revisão é R$ 0. [PR da rede direta](https://github.com/drguilhermecapel/Work-Easy/pull/47)

### Ensaio com três participantes

Em 27/11/2026, três sessões autenticadas no Chromium 156 usaram a aplicação e o Supabase locais. O motorista enviou o cadastro, um revisor independente aprovou e o motorista declarou disponibilidade. No cenário Saúde → Jabaquara, o passageiro aceitou a cotação de R$ 18,72. O motorista aceitou o trecho, registrou aproximação, embarque e conclusão. A conclusão ficou visível ao passageiro e o saldo recebido continuou em R$ 0. O lançamento simulado do revisor levou o caixa a R$ 18,72 e a comissão a R$ 1,87. O exercício usou dados fictícios e terminou com os controles de operação fechados. PSP, GPS físico e transporte em via pública têm evidências próprias a coletar.

### Capacidade e expansão com dados reais

Para cada corredor e faixa, estimar a ocupação do motorista por minutos de viagem remunerada divididos pelos minutos online. Recalcular custo por corrida concluída incluindo aproximação, retorno sem passageiro, espera, custo variável e turnos sem demanda. No estudo de capacidade dedicada, o ponto de equilíbrio em corridas por turno é o custo fixo adicional do turno dividido pela economia variável por corrida em relação à alternativa atual. Se a economia for zero ou negativa, o turno dedicado não se paga com o aumento de volume sob aquelas premissas. Para veículos próprios, incluir depreciação, seguro, motorista, manutenção, financiamento e valor residual, com os mesmos quilômetros vazios e taxa de utilização. A linha de base de 27/11 sustenta manter aquisição de frota e expansão suspensas até haver volume e renda de campo.

## Próximos atos externos

| Responsável | Próximo passo e evidência |
|---|---|
| Jurídico e representante legal | Revisar a minuta ao CMUV e obter enquadramento, lista vigente de requisitos e deferimento aplicável. Associar a referência documental à região antes de recrutar para viagens pagas. |
| Operações e seguradora | Conferir habilitação e apólice de cada motorista e veículo, cadastrar responsáveis pela revisão e pelas renovações, ensaiar sinistro e contato do suplente. |
| Finanças, contador e Asaas | Confirmar quem recebe, emite recibo fiscal, recolhe tributos, suporta tarifas e estornos e mantém capital de giro. Obter carteira do motorista, confirmar titularidade e medir split fixo com credenciais e autorização apropriadas. Conciliar em centavos o valor cobrado, o líquido e o repasse. |
| Mobile, Infraestrutura e Privacidade | Provisionar conta de mapas com direitos de uso e tráfego para o corredor, chaves FCM/APNs de homologação, builds assinados, aparelhos físicos e documentação da loja. Registrar entrega com tela bloqueada, consentimento e expurgo. |
| Operações e Dados | Completar as quatro janelas de descoberta, anotar demanda e oferta nos dois sentidos e congelar protocolo, piso líquido por hora do motorista, escala pagável e teto. Registrar por escrito a decisão sobre primeira viagem. |

[Minutas para revisão](../juridico/14-minutas-rede-direta.md) · [Fontes do enquadramento](../juridico/13-rede-direta-de-motoristas.md)
