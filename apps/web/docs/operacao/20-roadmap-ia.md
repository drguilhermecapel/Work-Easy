# O20 · Roadmap de inteligência artificial do WorkEasy

Versão 1 · 29/11/2026 · Planejamento. O cliente explica o que precisa, o WorkEasy organiza a solicitação e o profissional recebe um pedido claro e ferramentas para trabalhar. A primeira entrega deve completar a jornada web: descrição → pedido estruturado e revisável → proposta assistida → revisão pelo profissional → compartilhamento com o cliente. O profissional também pode começar pela proposta para um cliente próprio, sem depender da demanda do marketplace.

[Roadmap geral e linha de base](16-rede-propria-de-motoristas.md#roadmap-do-produto) · [Contratos e configuração dos assistentes](../arquitetura/ia-no-servidor.md) · [Decisão D16](../DECISOES.md#d16-ia-assistiva-no-workeasy) · [Métricas e portões](08-metricas-e-portoes.md#piloto-de-ia) · [Custos e oferta](09-modelo-financeiro.md#cenários-de-ia)

## Estado inicial por dimensão

Inspeção de `main` no [commit ba00105](https://github.com/drguilhermecapel/Work-Easy/commit/ba00105076906ca94750726d564585bf8d2d23bd). A especificação de cada incremento está registrada em O20 e tem refinamento previsto nos cartões. “Parcial” indica reaproveitamento com lacunas de aceite. “Não verificado” indica falta de evidência para aquele ambiente ou resultado. A coluna de testes descreve a cobertura versionada existente. O estado de implantação nas três funções se refere ao código já publicado no SHA-base, enquanto os incrementos de O20 aguardam implementação e aceite.

| ID | Especificação | Implementação | Interface | Testes automatizados | Serviço real | Implantação | Ativação | Resultado operacional/comercial |
|---|---|---|---|---|---|---|---|---|
| IA-00 | O20 | Parcial: consentimento, cota compartilhada e auditoria de orçamento/Cuidado | Consentimento e retorno ao manual em orçamento/Cuidado | Cota, consentimento, validação e falhas com simulações | Não verificado | Publicação em ba00105; configuração não verificada | Não verificado | Não medido |
| IA-01 | O20 + contrato atual | Parcial: classificação, urgência e resumo no servidor | Sem chamada em `/pedido` no SHA inspecionado | Handler, redação de contatos e cota com simulações | Não verificado | Publicação em ba00105 (O14) | Não verificado, controle do servidor inicia fechado | Não medido |
| IA-02 | O20 + contrato atual | Parcial: rascunho e referências de preço | `/pro/orcamentos`, com jornada manual de carteira e link | Handler, contrato do cliente, interface e Edge com Anthropic simulada | Não verificado | Publicação em ba00105 (O14) | Não verificado | Não medido |
| IA-03 | O20 | Busca, catálogo e filtros atuais como base | Busca existente; incremento planejado | Aceite do incremento pendente | Não verificado | Incremento planejado | Incremento planejado | Não medido |
| IA-04 | O20 | Incremento planejado | Planejada | Planejados | Não verificado | Planejada | Planejada | Não medido |
| IA-05 | O20 | Suporte existente como base | Atendimento existente; incremento planejado | Aceite do incremento pendente | Não verificado | Incremento planejado | Incremento planejado | Não medido |
| IA-06 | O20 | Agenda e regras de deslocamento existentes como base | Agenda e mobilidade existentes; incremento planejado | Aceite do incremento pendente | Não verificado para esta iniciativa | Incremento planejado | Incremento planejado | Não medido |
| IA-07 | O20 | Fluxos unitários como base | Visão de projeto planejada | Planejados | Não verificado | Planejada | Planejada | Não medido |
| IA-08 | O20 + contrato atual | Parcial: resumo semanal não clínico | `/cuidado/relatorios` | Handler, contrato do cliente e interface simulados | Não verificado | Publicação em ba00105 (O14) | Não verificado, abertura de Cuidado tem portões próprios | Não medido |

[O19](19-fechamento-de-engenharia.md) registra engenharia de mobilidade. [O14](14-entrega-multiplataforma.md#linha-de-base-de-29112026) registra os deploys de 29/11 no SHA inspecionado, o manifesto público da PWA e as pendências de OTP e aceite autenticado. O workflow do Supabase publicou as três funções. A configuração e a disponibilidade efetiva por função, além da integração com o fornecedor real, aguardam ensaio. A [issue #61](https://github.com/drguilhermecapel/Work-Easy/issues/61) é a referência para a auditoria de RPCs antes do piloto. Vincular os resultados pertinentes a cada fluxo e manter a própria issue como fonte da auditoria.

A execução da fase A está no [projeto Work Easy no Linear](https://linear.app/guilherme-capel/project/work-easy-2d28a9e1a492): [GUI-143 · IA-00](https://linear.app/guilherme-capel/issue/GUI-143/ia-00-homologar-integracoes-medir-consumo-e-preparar-piloto), [GUI-145 · IA-01](https://linear.app/guilherme-capel/issue/GUI-145/ia-01-integrar-pedido-assistido-editavel-a-jornada-pedido) e [GUI-144 · IA-02.1](https://linear.app/guilherme-capel/issue/GUI-144/ia-021-entregar-proposta-assistida-e-compartilhavel). Aproveitar GUI-138 na avaliação de UX do assistente, GUI-114 na auditoria de permissões e GUI-115/GUI-116 na conferência da jornada e do OTP. GUI-121 e GUI-130 registram os atos próprios de Cuidado. Os aceites e estimativas seguem neste documento.

## Registro de execução e próximos aceites

O plano de IA entrou na `main` em [#79](https://github.com/drguilhermecapel/Work-Easy/pull/79). A implementação da fase A foi integrada em [#80](https://github.com/drguilhermecapel/Work-Easy/pull/80), e o diagnóstico de IA-03.1 foi integrado em [#84](https://github.com/drguilhermecapel/Work-Easy/pull/84). O estado inicial acima é a referência anterior a esses incrementos. O08 define os portões e O09 os cenários econômicos.

| Dimensão | Fase A · IA-00, IA-01 e IA-02.1 | Fase B · IA-03.1 |
|---|---|---|
| Especificação | Planejada nos cartões abaixo e nos portões de O08. | Planejada em O20 e acompanhada em [GUI-146](https://linear.app/guilherme-capel/issue/GUI-146/ia-031-validar-a-classificacao-lexical-da-busca-de-ocupacoes). |
| Implementação | Integrada na main em `77a6c171`. Admissão por coorte, limites e telemetria no servidor. | Ensaio offline integrado na main em `ddfc0b48`, com conjunto inicial e conjunto complementar de QA. |
| Interface | Integrada na main. Pedido editável e proposta revisada antes da publicação, para marketplace e carteira própria. | A estratégia testada roda no script do ensaio. |
| Testes automatizados | Suíte web, pgTAP, Deno e ensaio Edge com fornecedor simulado. OTP local validado com código recebido no Mailpit. [CI da revisão integrada](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46671809272). | [CI da revisão integrada](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46674326319) aprovado. O diagnóstico mediu classificação de ocupações do catálogo com consultas sintéticas. |
| Serviço real | O responsável relatou a execução com a Anthropic. Relatório por função, revisão e consumo ainda sem comprovação. OTP hospedado pendente em GUI-116. | A classificação com consultas operacionais anotadas permanece pendente. |
| Implantação | A [publicação dedicada no Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46728232565) aplicou a migração `20261129230938` e publicou `request-assist` e `quote-assist` com JWT. A revisão web `57ceed1` passou na [publicação do domínio canônico](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46868077440). Em 2/12, `/pedido` respondeu HTTP 200 e o histórico hospedado confirmou a migração aplicada. | Ensaio offline. |
| Ativação | Coorte fechada. Em 2/12, a leitura agregada encontrou zero contas vigentes, zero chamadas registradas da fase A nas últimas 24 horas e ausência de configuração das duas flags e do orçamento. A aprovação depende dos portões de O08. | As alternativas permanecem no ensaio. |
| Resultado operacional ou comercial | Sem resultado medido da coorte. | Sem resultado medido na operação. |

**Ordem de encerramento da fase A.** As conferências com a Anthropic e com o Auth hospedado podem avançar em paralelo. Produto e Operações podem confirmar oferta e recrutar participantes enquanto QA prepara o ensaio integrado. Aplicar os portões de mobilidade quando o atendimento incluir transporte.

| Ordem | Trabalho e papel responsável | Evidência para fechar |
|---|---|---|
| 1 · IA-00.1/00.2 | Plataforma e QA homologam `request-assist` e `quote-assist` com dados sintéticos e chave de teste vinculada ao ambiente autorizado. Dados concilia as tentativas com o consumo. | Relatório por função com SHA, ambiente, modelo, resultado, latência, tokens, custo e conciliação. O responsável aprovou até US$ 10 para a homologação. O script isolado tem limite de US$ 0,10 por execução e reserva de US$ 0,022. [GUI-143](https://linear.app/guilherme-capel/issue/GUI-143/ia-00-homologar-integracoes-medir-consumo-e-preparar-piloto) |
| 2 · Sessão hospedada | Plataforma confere a configuração do Auth com credencial válida. QA usa as três caixas de teste controladas previstas no aceite. | A publicação web de 2/12 conferiu remetente e modelos. Recebimento do código, sessão, expiração, reutilização e logout nas caixas previstas seguem pendentes. [GUI-116](https://linear.app/guilherme-capel/issue/GUI-116/p4-comprovar-otp-por-e-mail-em-tres-provedores) · [Execução](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46868077440) |
| 3 · IA-01, IA-02.1, IA-00.3 | Engenharia e QA exercitam as duas origens com contas de teste distintas. Conferem consentimento, edição, publicação, compartilhamento, cotas e pausa. | Evidência ponta a ponta na revisão candidata, com isolamento por conta, preço conferido, continuidade manual e retorno seguro. [Portão técnico](08-metricas-e-portoes.md#portões-de-liberação-e-pausa) |
| 4 · IA-00.4 | Operações confirma oferta por região, categoria e horário. Produto observa a usabilidade com clientes e profissionais. | Uma região e até duas categorias com oferta confirmada. Evidência de 5–8 participantes por perfil aplicável. A última leitura agregada em GUI-143 encontrou um pedido aberto e nenhum prestador aprovado que aceita pedidos. A carteira própria admite ensaio independente com profissionais recrutados. [Roteiro](08-metricas-e-portoes.md#piloto-de-ia) |
| 5 · IA-00.4 | Produto, Plataforma, Operações e Privacidade registram a decisão de publicação e exposição separadamente. Dados acompanha os resultados no período aprovado. | Revisão publicada identificada, coorte com validade e limites, mecanismo de pausa ensaiado e decisão registrada. Métricas comerciais e margem avaliadas com o denominador e as janelas de O08 e O09. |

O [placar de O16](16-rede-propria-de-motoristas.md#progresso-comparável) mantém a abertura de O20 em 0/100. Os PRs e ensaios desta revisão acrescentam evidência parcial. O aceite integral dos cartões ponderados ainda precisa de registro, portanto o fechamento conserva **0/100 de crédito técnico formal**, com implantação, ativação e resultado em acompanhamento próprio. O percentual global do produto segue sem cálculo por falta de denominador comum aprovado. IA-08 conserva o aceite próprio da linha de Cuidado.

O ensaio isolado de IA-00 registra uma linha por chamada de pedido ou orçamento e marca aprovação após validar a sugestão. Testes com respostas fictícias conferem recusa, corte, consumo fora da faixa, HTTP de erro e falha de transporte. O resumo traz revisão, janela UTC, resultados e custo estimado do consumo conhecido. A conciliação que encerra IA-00.1 e IA-00.2 exige a execução com credencial de teste e o relatório de consumo do workspace autorizado. [Procedimento de homologação](../arquitetura/ia-no-servidor.md#ensaio-isolado-com-a-api-real) · [Teste do relatório](../../test/ops/anthropic-homologation.test.ts)

## Backlog e aceite

Os IDs e seus sufixos identificam o trabalho no backlog versionado, seguindo o formato de cartões de O16/O17. Os papéis são propostos. As estimativas em dias-pessoa incluem engenharia e QA e supõem reaproveitamento dos fluxos atuais, primeira coorte web, catálogo vigente e um ambiente de homologação disponível. Aguardos de fornecedores, revisão jurídica, recrutamento e observação têm calendário próprio. Cada tarefa herda a prioridade, o problema, as métricas e o portão do cartão, salvo indicação expressa. Registrar prova com SHA, ambiente, caso e resultado observado. O portão comum, a liberação por coorte e o procedimento de pausa ficam em [O08](08-metricas-e-portoes.md#piloto-de-ia).

### IA-00 · Validação, observabilidade e custo

**P0 · 13–23 dias-pessoa, incluindo preparação do piloto.** Engenharia de plataforma, Dados e QA, com Finanças e Privacidade. Falhas silenciosas e despesa sem atribuição dificultam sustentar o serviço. Reusar o adaptador Anthropic, validação estrutural, `take_assist_quota`, consentimento e auditoria. Depende de ambiente isolado, acesso autorizado à API, política de dados e orçamento de teste aprovado. Aplicar a auditoria #61 às RPCs realmente usadas no piloto.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-00.1 | Plataforma e QA · 2–3 d | Inventariar implantação, controles, versão do modelo e parâmetros por função. Em homologação autorizada, executar casos representativos de resposta válida, recusa, corte, falta de consentimento, falha e indisponibilidade. Guardar resultados sanitizados. Validar request/quote primeiro e Cuidado quando sua operação e dados permitirem. |
| IA-00.2 | Plataforma e Dados · 4–6 d | Atribuir cada tentativa à funcionalidade e tarefa, registrando versão de modelo, esquema/configuração e tarifa, tokens quando reportados, custo, latência e motivo de rejeição. Limitar no servidor tamanho de entrada e saída, tentativas e consumo por conta, função e período, inclusive sob concorrência. Conciliar amostra com fornecedor e marcar consumo desconhecido. Comprovar remoção de conteúdo pessoal dos eventos e expurgo. |
| IA-00.3 | Plataforma, Produto e QA · 2–4 d | Usar controles independentes por função e coorte, com desligamento no servidor. Medir exibição, aplicação e edição de sugestões. Demonstrar que desligamento, limite e falha preservam rascunho, formulários manuais e propostas já compartilhadas. |
| IA-00.4 | QA, Produto e Operações · 5–10 d | Fechar o aceite integrado de IA-01/02, publicar em ambiente autorizado com a exposição fechada, conferir versão/ambiente e ensaiar rollback. Executar usabilidade, congelar protocolo, confirmar oferta e registrar a decisão sobre exposição conforme O08. A coleta de campo e o aceite comercial têm janela própria. |

**Medição e liberação.** Tentativas por tarefa, cobertura de atribuição e conciliação, custo por tarefa, p95 de latência e proporção de falhas/rejeições por função. O teto e a atribuição por tentativa protegem a margem. O retorno ao manual protege a conclusão. Alertar e pausar no teto autorizado ou em incidente de dados, conforme O08.

### IA-01 · Pedido assistido

**P0 · 7–12 dias-pessoa.** Produto, Design, Engenharia web/backend e QA. Um pedido incompleto gera esclarecimentos e abandono. O cliente descreve a necessidade em linguagem natural, confere a categoria, responde a poucas perguntas sobre lacunas do serviço e revisa os campos antes de publicar. Reusar [`request-assist`](../../supabase/functions/request-assist/), [`Pedido.tsx`](../../pages/cliente/Pedido.tsx), [`createRequest`](../../services/requests.ts), catálogo e políticas. Depende de IA-00, sessão de teste com OTP e permissões do pedido.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-01.1 | Web e Design · 4–7 d | Integrar a assistência opcional a `/pedido` com consentimento revogável e rascunho editável. Limitar a rodada inicial a até três perguntas pertinentes. Testar edição, recusa, retomada manual e confirmação explícita antes de criar o pedido. |
| IA-01.2 | Backend e QA · 3–5 d | Validar categoria contra catálogo ativo e regras da ocupação. Informação ausente permanece pendente. Testar com sessão, perfis distintos e dados autorizados de homologação, incluindo categoria inválida, dado inventado e publicação duplicada. Rastrear início, conclusão, abandono, tempo e correções. |

**Medição e liberação.** Pedido válido por início, tempo até publicar, correções por sugestão aplicada e esclarecimentos por pedido. Abrir por categoria com oferta confirmada após O08. Fechar a assistência se o pedido puder publicar sem revisão ou incluir fatos incorretos com impacto material.

### IA-02 · Orçamento assistido e ferramentas do profissional

**P0 · 6–10 dias-pessoa para proposta. P1 · 6–11 dias-pessoa para carteira.** Produto, Engenharia Pro e QA, com Operações. O profissional perde tempo convertendo pedidos e conversas em propostas. Reusar [`quote-assist`](../../supabase/functions/quote-assist/), [`QuoteAssist`](../../components/pro/QuoteAssist.tsx), [Orçamentos](../../pages/pro/Orcamentos.tsx), [Serviços](../../pages/pro/Servicos.tsx), [Clientes](../../pages/pro/Clientes.tsx), [Agenda](../../pages/pro/Agenda.tsx) e [orçamento por link](../../services/quotes.ts). IA-00 dá o aceite do fornecedor. IA-01 é necessária para o ensaio de ponta a ponta do marketplace. Carteira própria usa autenticação Pro e os fluxos já existentes.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-02.1 · P0 | Engenharia Pro e QA · 6–10 d | Levar o contexto autorizado do pedido ao rascunho. Estruturar escopo, itens, materiais, exclusões, condições e perguntas pendentes. Preços exigem referência cadastrada/confirmada ou ficam pendentes. Conferir totais no sistema e exigir revisão antes de compartilhar ou assumir compromisso. Ensaiar no mesmo recorte o pedido confirmado → proposta → link, além de uma proposta para cliente próprio. |
| IA-02.2 · P1 | Engenharia Pro, Design e Operações · 6–11 d | Facilitar a entrada de demandas de outros canais, vínculo com cliente próprio e passagem à agenda. Preparar textos de abertura e acompanhamento para revisão. Testar vínculo e aceite pelo destinatário, visibilidade por conta, conflito de agenda e ausência de envio automático. |

**Medição e liberação.** Tempo até proposta válida, sugestões aproveitadas/editadas, propostas compartilhadas, aceite e retenção Pro, com recorte da origem. Habilitar rascunho para a coorte após O08. Pausar a função diante de preço sem referência, acesso cruzado ou compartilhamento sem confirmação.

Para demanda de outro canal, o profissional abre um orçamento para o cliente da carteira, revisa o conteúdo e compartilha o link. Após o aceite pelo link, um orçamento de cliente próprio com serviço em aberto oferece mensagem editável para combinar o horário e abre o formulário da agenda com o cliente selecionado. A mensagem depende do envio pelo profissional no WhatsApp. O atendimento depende de preenchimento e confirmação na agenda, onde as regras de conflito continuam valendo.

### IA-03 · Busca e seleção explicável

**P1 · 9–16 dias-pessoa.** Engenharia de busca, Produto, Dados e Operações. Descrições imprecisas e pouca oferta geram buscas vazias ou resultados inviáveis. Reusar catálogo, sinônimos, elegibilidade, [busca](../../services/discovery.ts) e disponibilidade. Depende de diagnóstico de busca atual, dados confiáveis e oferta suficiente por célula. Respeitar políticas por ocupação, incluindo D6.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-03.1 | Busca e Dados · 4–7 d | Separar classificação do serviço e seleção. Avaliar consultas vazias, sinônimos e erros de linguagem com amostra anotada. Comparar busca atual e melhoria lexical. Só levar semântica/híbrida a teste se houver falha relevante e medível. |
| IA-03.2 | Busca, Produto e Operações · 5–9 d | Filtrar por serviço, região, disponibilidade e requisitos antes de ordenar. Mostrar razões verificáveis, tratamento de região sem oferta e oportunidades a novos elegíveis. Testar explicações contra as fontes, vedações por ocupação e reversão à ordenação anterior. |

**Medição e liberação.** Buscas vazias e contratações por busca, conclusão e cancelamento por contratação, exposição por profissional elegível e tempo de cadastro. Ensaiar em modo sombra e ampliar por célula após revisão de elegibilidade e distribuição. Reverter se a ordenação expuser profissionais inelegíveis ou concentrar oportunidades além da guarda definida antes do teste. Semelhança textual indica correspondência da descrição ao serviço. Qualidade profissional requer evidência própria.

#### Diagnóstico inicial de IA-03.1

O [ensaio reproduzível](../../scripts/diagnose-occupation-search.ts) usa as 1.710 ocupações do catálogo versionado e 24 entradas sintéticas em português brasileiro. Os 18 casos com intenção anotada abrangem nomes, sinônimos, descrições e variações de escrita. Os seis demais pedem clareza ou ficam fora da tarefa. A anotação aceita mais de um slug quando o texto é compatível com mais de uma ocupação.

| Abordagem | Primeira posição | Entre as três primeiras | Em toda a lista | Intenção clara sem resultado | Ambíguas com resultado |
|---|---:|---:|---:|---:|---:|
| Busca web atual, até 8 resultados | 10/18 | 10/18 | 10/18 | 8/18 | 0/6 |
| Candidatos do assistente, até 20 | 10/18 | 14/18 | 16/18 | 0/18 | 5/6 |
| Busca web com candidatos quando vazia | 12/18 | 15/18 | 16/18 | 0/18 | 5/6 |
| Mesmo recurso, a partir de dois termos distintos | 12/18 | 14/18 | 15/18 | 1/18 | 3/6 |

Cada acerto exige uma ocupação anotada na posição indicada. Lista vazia mede cobertura, e resultado exibido em caso ambíguo mede exposição prematura. Por exemplo, o vocabulário atual encontra “faxina”, mas a busca web fica vazia com “minha pia está vazando”. O seletor do servidor ainda perde a intenção de pintura e traz candidatos em consultas como “não sei”. A lista do servidor alimenta a classificação. Ela também inclui resultados que o assistente ainda pode descartar.

O resultado sustenta testar em modo sombra sinônimos de ação e objeto e respostas de esclarecimento quando a consulta é vaga. A alternativa lexical ficou com 3/6 exposições ambíguas mesmo com o filtro. Antes de escolher uma implementação, repetir com um conjunto de validação separado, anotado por Produto e Operações. Registrar acerto nas primeiras posições, consultas sem resultado e sugestões em entradas ambíguas. Avaliar o catálogo e a seleção do prestador em etapas próprias. Região, elegibilidade e agenda dependem de dados operacionais.

Reproduzir em `apps/web` com `node --experimental-transform-types scripts/diagnose-occupation-search.ts`. O relatório mostra cada consulta e seus resultados. A amostra serve para encontrar falhas de classificação. Contratação e conclusão dependem do ensaio de campo em O08.

#### Ensaio complementar de IA-03.1

O mesmo script recebe `qa` para reproduzir as 18 descrições anotadas em [GUI-146](https://linear.app/guilherme-capel/issue/GUI-146/ia-031-validar-a-classificacao-lexical-da-busca-de-ocupacoes). Além das duas alternativas anteriores, o ensaio testou um recurso acionado quando a busca web fica vazia. Ele procura uma expressão inteira de uma ocupação ou de um sinônimo, após normalizar o texto e remover palavras comuns. Cada expressão precisa ter dois termos distintos. Uma variante exige que os termos apareçam juntos e na mesma ordem. A outra aceita todos os termos em qualquer ordem.

| Abordagem no conjunto de QA | Primeira posição | Entre as três primeiras | Em toda a lista | Intenção clara sem resultado | Ambíguas com resultado |
|---|---:|---:|---:|---:|---:|
| Busca web atual | 0/12 | 0/12 | 0/12 | 12/12 | 0/6 |
| Busca web com candidatos quando vazia | 8/12 | 11/12 | 12/12 | 0/12 | 6/6 |
| Mesmo recurso, a partir de dois termos distintos | 8/12 | 11/12 | 12/12 | 0/12 | 6/6 |
| Expressão inteira, com termos juntos e na mesma ordem | 0/12 | 0/12 | 0/12 | 11/12 | 0/6 |
| Todos os termos de uma mesma expressão, em qualquer ordem | 0/12 | 0/12 | 0/12 | 11/12 | 0/6 |

No conjunto inicial, permitir os termos em qualquer ordem recuperou o caso de vidraceiro, passando de 10/18 para 11/18 entre as três primeiras, com 0/6 exposições ambíguas. Na amostra de QA, ambas as variantes de expressão só sugeriram resultados para a busca de aula de Excel. As ocupações sugeridas eram genéricas e ficaram fora da anotação para essa consulta. O limiar de dois termos da alternativa anterior também ficou insuficiente diante das seis consultas vagas de QA.

Manter as variantes no ensaio offline. Para a próxima comparação, Produto e Operações devem anotar outra amostra antes de ajustar sinônimos, incluindo descrições com ação e objeto, ambiguidades e serviços sem categoria única. Comparar a recuperação e as sugestões indevidas. Usar as evidências desse conjunto para decidir se a busca deve pedir esclarecimento ou se há ganho em experimentar busca semântica. Esta etapa amplia a evidência sintética de classificação. Seleção de prestadores e resultado de campo seguem os critérios de IA-03.2 e O08.

Em `apps/web`, execute `node --experimental-transform-types scripts/diagnose-occupation-search.ts qa`. O argumento `initial` reproduz a amostra inicial.

#### Validação separada de IA-03.1

O conjunto `validation` contém 30 consultas sintéticas em português brasileiro, anotadas para o ensaio de engenharia antes da comparação. São 20 intenções com pelo menos uma ocupação adequada e 10 casos que pedem esclarecimento, trazem vários serviços ou ficam fora da busca. A nova hipótese atua quando a busca web fica vazia. Ela exige dois termos distintos da mesma expressão do catálogo, aceita até um termo ausente, prefere mais acertos e, em seguida, expressões completas. Sem uma ocupação isolada na melhor pontuação, abstém-se.

| Abordagem | Primeira posição | Entre as três primeiras | Em toda a lista | Intenção clara sem resultado | Ambíguas, compostas ou fora do escopo com resultado |
|---|---:|---:|---:|---:|---:|
| Busca web atual | 3/20 | 3/20 | 3/20 | 17/20 | 0/10 |
| Busca web com candidatos quando vazia | 10/20 | 17/20 | 19/20 | 0/20 | 10/10 |
| Mesmo recurso, a partir de dois termos distintos | 10/20 | 17/20 | 19/20 | 0/20 | 10/10 |
| Expressão inteira, com termos juntos e na mesma ordem | 6/20 | 7/20 | 7/20 | 13/20 | 3/10 |
| Todos os termos de uma expressão, em qualquer ordem | 9/20 | 10/20 | 10/20 | 9/20 | 3/10 |
| Uma ocupação com suporte de pelo menos dois termos | 10/20 | 10/20 | 10/20 | 9/20 | 3/10 |

A última hipótese levou a busca web de 0/12 a 4/12 acertos entre as três primeiras no QA, com 0/6 exposições indevidas. No conjunto de validação, ela sugeriu uma ocupação para dois pedidos com serviços distintos e para um pedido de cancelamento. Também classificou a limpeza pós-reforma como serviço de empreiteiro. A decisão de engenharia é manter as variantes no diagnóstico. Os resultados sustentam avaliar detecção de pedidos sem intenção única e, com uma amostra revisada por Produto e Operações, comparar uma hipótese semântica quando houver evidência de ganho. O aceite de modo sombra em campo segue aberto no [GUI-146](https://linear.app/guilherme-capel/issue/GUI-146/ia-031-validar-a-classificacao-lexical-da-busca-de-ocupacoes).

Em `apps/web`, execute `node --experimental-transform-types scripts/diagnose-occupation-search.ts validation` para reproduzir os resultados por consulta.

#### Sinais de intenção múltipla e de atendimento existente

O diagnóstico offline compara a variante de expressões do catálogo com e sem uma verificação adicional. A verificação sinaliza pedidos de cancelamento ou reagendamento de um atendimento existente quando o texto explicita o alvo. Também sinaliza ações de serviço em partes distintas do texto quando as listas de até três ocupações mais bem pontuadas por parte são disjuntas. Quando surge um sinal, a variante retorna uma lista vazia.

| Amostra sintética | Acertos entre as três primeiras, antes → depois | Consultas sem intenção única com sugestão, antes → depois | Sinais em consultas com intenção única |
|---|---:|---:|---:|
| Inicial | 11/18 → 11/18 | 0/6 → 0/6 | 0/18 |
| QA | 4/12 → 4/12 | 0/6 → 0/6 | 0/12 |
| Validação | 10/20 → 10/20 | 3/10 → 0/10 | 1/20 |
| Intenção | 6/9 → 6/9 | 4/9 → 0/9 | 2/9 |

Em validação, a variante removeu as sugestões de V25, V26 e V29. Na amostra de intenção, removeu as de I01, I04, I05 e I09. As listas de ocupações também divergiram em três consultas com um único serviço (V12, I14 e I15). A variante anterior já retornava lista vazia nesses casos, o que explica a ausência de perda medida de acertos. O cancelamento implícito em I06 passou sem sinal, e a classificação incorreta de V20 e I10 persistiu. Esses casos mantêm a hipótese no diagnóstico. O modo sombra ainda depende de amostra de campo anotada e de revisão de Produto e Operações. [GUI-146](https://linear.app/guilherme-capel/issue/GUI-146/ia-031-validar-a-classificacao-lexical-da-busca-de-ocupacoes)

Reproduza em `apps/web` com `node --experimental-transform-types scripts/diagnose-occupation-search.ts intent`. O relatório discrimina os sinais e as sugestões por consulta.

#### Contexto e termos curtos

O diagnóstico acrescenta uma hipótese que preserva termos curtos do catálogo como `TV`, `PC`, `ar` e `pó`, aproxima algumas formas verbais e nominais e usa o último pedido explícito quando ele tem evidência lexical suficiente. A pontuação exige pelo menos dois termos compartilhados com o nome ou um sinônimo de catálogo, usa a correspondência com o nome para desempatar e se abstém quando persiste o empate. Sinais adicionais cobrem cancelamento de serviço já marcado, indecisão explícita e compra avulsa de produto.

| Amostra sintética | Acertos entre as três primeiras, referência → hipótese | Consultas sem intenção única com sugestão, referência → hipótese |
|---|---:|---:|
| Inicial | 11/18 → 13/18 | 0/6 → 0/6 |
| QA | 4/12 → 6/12 | 0/6 → 0/6 |
| Validação | 10/20 → 11/20 | 0/10 → 0/10 |
| Intenção | 6/9 → 7/9 | 0/9 → 0/9 |
| Contexto | 2/11 → 10/11 | 2/7 → 0/7 |
| Total | 33/70 → 47/70 | 2/38 → 0/38 |

A referência é a variante de expressões do catálogo com verificação de intenção. As consultas com intenção única sem sugestão caíram de 33 para 20. A hipótese recuperou a limpeza pós-obra em V20 e a instalação de suporte de TV em I10. Sinalizou I06 como cancelamento de atendimento existente e manteve a lista vazia. Passou a sugerir indevidamente professor particular em Q06 e Q08, rotulados como aulas específicas de Excel e espanhol.

A amostra Contexto é sintética e foi consultada durante o ajuste da hipótese. O resultado mede o comportamento offline das regras conhecidas. O aceite em modo sombra requer amostra de campo anotada, autorização para o uso dos dados e revisão de Produto e Operações. [GUI-146](https://linear.app/guilherme-capel/issue/GUI-146/ia-031-validar-a-classificacao-lexical-da-busca-de-ocupacoes)

Em `apps/web`, execute `node --experimental-transform-types scripts/diagnose-occupation-search.ts context`. Os conjuntos anteriores seguem disponíveis como `initial`, `qa`, `validation` e `intent`. [Diagnóstico](../../scripts/diagnose-occupation-search.ts)

#### Tema de aulas particulares

A hipótese adicional refina a sugestão genérica de professor particular quando o pedido liga um tema a uma aula. Ela procura o tema no início do trecho após a menção a aula ou professor particular e usa os nomes das ocupações da área Aulas. Se houver mais de uma ocupação possível pela escolha de temas, a lista fica vazia.

| Amostra sintética | Acertos entre as três primeiras, referência → hipótese | Consultas sem intenção única com sugestão, referência → hipótese |
|---|---:|---:|
| Cinco amostras anteriores | 47/70 → 49/70 | 0/38 → 0/38 |
| Aulas particulares | 3/10 → 8/10 | 2/4 → 0/4 |

A referência é a hipótese de contexto e termos curtos. Q06 e Q08 passaram a sugerir as aulas de Excel e espanhol anotadas. Na nova amostra, o pedido de aula de edição de vídeo em L03 ainda trouxe o serviço de edição, e o pedido de aula de golfe em L12 manteve a sugestão genérica. A amostra sintética de 14 casos foi usada durante o ajuste. O aceite em modo sombra depende de dados de campo autorizados e de revisão de Produto e Operações. [GUI-146](https://linear.app/guilherme-capel/issue/GUI-146/ia-031-validar-a-classificacao-lexical-da-busca-de-ocupacoes)

Em `apps/web`, execute `node --experimental-transform-types scripts/diagnose-occupation-search.ts lessons`. O relatório mostra a referência e a hipótese para cada consulta.

#### Ensaio controlado de IA-03.2

O [teste pgTAP](../../supabase/tests/database/215_provider_selection_shadow.test.sql) compara a busca publicada e uma hipótese de seleção em um bairro sintético, com dia e duração definidos. A busca devolve quatro perfis aprovados. A hipótese conserva dois, na ordem relativa da busca. Um dos perfis excluídos tem apenas um serviço inativo e o outro está sem janela compatível. A hipótese também testa pausa de pedidos, bairro sem oferta, bloqueio entre contas, folga, conflito com plantão e confirmação de registro profissional exigido.

O teste usa a ocupação aprovada e a área da busca, a oferta ativa e a agenda. As justificativas de inclusão se limitam a esses sinais. O caso de conflito demonstra que a agenda pública pode ocultar a existência de um plantão de outro domicílio. O comparativo é interno e temporário. Antes de expor qualquer filtro de disponibilidade, Produto e Privacidade precisam conferir se consultas sucessivas permitiriam inferir um plantão, além de validar as justificativas com o usuário. O horário pode mudar até a contratação, quando as regras do servidor são reaplicadas.

O ensaio usa uma página de até 100 perfis e dados fictícios. A comparação operacional deve usar a oferta elegível completa dentro do recorte, conferir a exposição de novos prestadores e medir a distribuição antes de alterar a ordenação. A busca publicada continua sendo a referência de retorno. O [GUI-147](https://linear.app/guilherme-capel/issue/GUI-147/ia-032-selecionar-prestadores-elegiveis-com-criterios-verificaveis) acompanha a oferta real e o aceite.

### IA-04 · Áudio e fotos

**P2 · 10–18 dias-pessoa.** Engenharia web/backend, Design, Privacidade e QA. Digitar é difícil em alguns contextos e imagens podem evitar esclarecimentos. Reusar o rascunho e revisão de IA-01. Depende de resultado da jornada em texto, necessidade observada, fornecedor homologado, política de arquivos e envelope de custos de mídia.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-04.1 | Web, Backend e QA · 5–9 d | Transcrever áudio curto, com limites de duração, tamanho e quantidade no servidor e texto corrigível antes de uso. Validar PT-BR com ruído, sotaques e vocabulário de serviços. Medir minutos faturados, correções e tempo por pedido. |
| IA-04.2 | Backend, Privacidade e QA · 5–9 d | Usar fotos para observações e perguntas. Marcar medidas e inferências que exigem confirmação. Testar quantidade/tamanho, acesso por conta, remoção de metadados, expiração e exclusão. Medir uso e custo de imagens à parte. |

**Medição e liberação.** Uso de mídia por início, correções, conclusão, tempo e esclarecimentos em comparação com texto. Abrir cada modalidade separadamente após comprovar ganho suficiente para cobrir a complexidade. Pausar a modalidade se estourar custo, falhar o isolamento ou perder qualidade.

No campo de descrição, uma pesquisa opcional pode consultar a preferência por texto, áudio, fotos ou ambos. Ela exige a coorte vigente de pedidos e a chave própria `request_media_study_enabled`, desligada por padrão e independente de credenciais ou faturamento de IA. A opção só é registrada após confirmação do participante. O banco mantém uma resposta por conta, permite revisão e retirada, inclui a resposta no download de dados e a remove na exclusão da conta. A leitura expira em 30 dias e a rotina diária elimina os registros vencidos.

A [consulta de preferências](pedido-preferencia-midia.sql) calcula a distribuição das respostas válidas e permite excluir contas de ensaio. A participação é voluntária. Os totais descrevem quem respondeu. A comparação de conclusão, desistência, correções e custo por modalidade ainda exige a amostra controlada e a homologação do fornecedor de mídia.

#### Ensaio de preparação do áudio

O [ensaio com clipes fictícios](../../test/functions/request-audio-preparation.test.ts) prepara em memória um WAV PCM de 16 bits, mono ou estéreo, com taxa entre 8 e 48 kHz. O limite é de um clipe, até 30 segundos e 6 MiB. A duração vem da quantidade de amostras e da taxa validada, após a conferência dos tamanhos e do alinhamento. A saída mantém as amostras e recria o cabeçalho sem blocos de metadados. Arquivos truncados, formatos incompatíveis, blocos duplicados e clipes acima dos limites são recusados.

Na comparação local com FFmpeg, um tom fictício de 1,25 segundo perdeu o comentário do arquivo e manteve todas as amostras decodificadas, byte a byte. Captura em aparelhos, transcrição em PT-BR com ruído e sotaques, revisão editável, custo e retenção aguardam homologação própria.

#### Ensaio de preparação das fotos

O [ensaio com arquivos fictícios](../../test/functions/image-metadata.test.ts) prepara JPEG e PNG estáticos em memória. Ele limita a três imagens, com até 4 MiB por foto e 8 MiB no lote, além de 4.096 pixels por lado e 12 milhões de pixels por foto. A preparação verifica o formato pelos bytes e a estrutura dos quadros. Ela descarta metadados, partes privadas e bytes fora do fim da imagem. O JPEG conserva cabeçalhos fixos que ajudam a interpretar a cor e o PNG conserva blocos essenciais de imagem e cor.

O ensaio exercita formato incompatível, resolução excessiva, arquivo truncado e imagem animada. A verificação é estrutural e o conteúdo visual continua dentro dos pixels. Um JPEG e um PNG sintéticos preservaram dimensões e pixels decodificados na comparação local. Permissões por conta, retenção de arquivos enviados e uso das fotos para observações exigem homologação própria.

Na comparação sintética com JPEG e PNG, a retirada do EXIF mudou a orientação exibida de 24 × 40 para 40 × 24 pixels. Retirar o perfil ICC antes da conversão de cor também alterou os valores RGB exibidos. A preparação passa a devolver `orientation` quando a orientação EXIF exige transformar os pixels, `color_profile` quando há perfil ICC ou declaração PNG `cICP` e `structure` para EXIF de orientação malformado. O ensaio preserva os blocos PNG aceitos de cor, como `sRGB`.

Para repetir a preparação nesses casos, o ensaio usou quatro PNGs exportados localmente após aplicar a orientação EXIF aos pixels ou converter a cor para sRGB. Os quatro preservaram dimensões e pixels decodificados após a nova preparação. A normalização e a conferência em aparelhos fazem parte da próxima homologação. [GUI-149](https://linear.app/guilherme-capel/issue/GUI-149/ia-04-avaliar-audio-e-fotos-no-fluxo-de-pedido)

### IA-05 · Suporte contextual

**P2 · 10–18 dias-pessoa.** Operações de suporte, Engenharia e Privacidade. Buscar informações dispersas aumenta recontatos. Reusar [manual de suporte](07-suporte-disputas-e-moderacao.md), políticas vigentes e estados de pedido, proposta, agenda e pagamento. Depende de fontes atualizadas, permissões por vínculo e equipe humana disponível.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-05.1 | Engenharia e Privacidade · 5–9 d | Ler fontes versionadas e estados reais autorizados. Evidenciar conferência de resposta contra o sistema de origem, incluindo falta de dado, dados desatualizados e acessos negados de outra conta. |
| IA-05.2 | Operações e QA · 5–9 d | Exibir resumos dos combinados e alterações com referência, preparar histórico mínimo para atendimento humano e encaminhar disputas, ambiguidades e ações operacionais. Testar escalada e continuidade pelo canal humano. |

**Medição e liberação.** Resolução por caso, recontato, satisfação e custo por resolução. Começar com rascunho para operadores. Pausar resposta automática se houver divulgação indevida, informação operacional materialmente incorreta ou piora acima da guarda de recontato.

Com acesso autorizado, execute a [consulta agregada de suporte](suporte-linha-de-base.sql) para contar, separadamente, as tarefas da fila do servidor e as contestações. A consulta retorna aberturas e resoluções dos 30 dias anteriores, além das pendências no corte. Uma tarefa do servidor e uma contestação podem decorrer do mesmo caso. As contagens podem incluir registros de ensaio quando existirem.

Para medir as lacunas de atendimento, Operações consolida também o registro autorizado dos canais humanos conforme o [playbook de suporte](07-suporte-disputas-e-moderacao.md#2-canais-de-entrada). Registre categoria, fonte consultada, tempo de atendimento, recontato e desfecho para cada caso elegível. O relatório de decisão usa agregados. Sem casos elegíveis, taxas de resolução e recontato e custo por resolução ficam sem denominador. O primeiro recorte ainda depende dessa amostra, da revisão das fontes e da comprovação de encaminhamento humano. [GUI-151](https://linear.app/guilherme-capel/issue/GUI-151/ia-05-avaliar-suporte-assistido-com-fontes-e-escalada-humana)

Em **Disputas abertas**, a administração pode preparar um rascunho de encaminhamento. A consulta relê a situação, os pagamentos e os dois eventos mais recentes do atendimento. O rascunho inclui a referência, a hora da consulta, o valor registrado e os estados encontrados. A consulta dos eventos pede somente estado e horário. O rascunho pode ser revisado no painel, e a equipe decide o encaminhamento e qualquer ação sobre o caso. Se a disputa sair da fila ou as fontes divergirem, a atualização retira o rascunho e indica conferência manual. O ensaio cobre a ausência de escopo administrativo, a perda de acesso, a divergência e a omissão de nomes e relatos. A validação com a equipe e a continuidade pelo canal humano seguem abertas.

### IA-06 · Agenda, deslocamento e recorrência

**P2 para agenda/recorrência · 8–14 dias-pessoa. P3 para deslocamento com terceiros · 6–11 dias-pessoa.** Engenharia de agenda e mobilidade, Operações e QA. Intervalos e deslocamentos mal avaliados geram faltas e reduzem margem. Reusar agenda, compromissos e regras de serviço. Vincular a logística a [O17](17-paridade-funcional-de-mobilidade.md) e aos atos aplicáveis de [O18](18-pacote-de-ativacao.md).

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-06.1 · P2 | Agenda e Operações · 8–14 d | Sugerir horários por duração e intervalos, indicar conflito, preparar reagendamento e recontratação recorrente para confirmação. Testar concorrência, respeito ao compromisso existente e consentimento a cada mudança. Depende de dados da agenda e volume de reagendamentos/retorno. |
| IA-06.2 · P3 | Mobilidade e QA · 6–11 d | Acrescentar tempo de deslocamento, rota e custo verificáveis, com validade e origem. Comprovar indisponibilidade e recuo para agenda manual. Atos externos de transporte se aplicam aos trechos que os exigem. Depende de disponibilidade, cobertura, condições e acesso do fornecedor correspondente. |

**Medição e liberação.** Pontualidade e faltas por compromisso, cancelamento, reagendamento aceito, recorrência e margem por atendimento. Piloto de agenda pode preceder logística. Suspender sugestões de fonte desatualizada ou que conflitem com compromisso confirmado.

A agenda permite usar um atendimento concluído de cliente próprio como referência de cliente, ocupação e duração. O profissional informa dia, início e valor e pode aplicar a duração anterior para preencher o término. A agenda sinaliza sobreposição com compromissos carregados e o servidor valida a reserva na confirmação. Se a duração atravessar a meia-noite, o término segue manual. Cada criação é individual.

Para preparar uma mudança em um compromisso futuro com cliente próprio, o profissional escolhe um novo intervalo. A agenda confere outros atendimentos e folgas carregados e prepara uma mensagem editável com os dois horários para pedir o aceite do cliente. O compromisso original continua reservado durante essa conversa.

Depois de combinar o novo horário com o cliente, o profissional registra o aceite e aplica a mudança. O servidor preserva o identificador, o escopo e o preço do atendimento próprio aceito. Ele revalida o horário anterior e os conflitos de agenda. Cobranças ou viagens vinculadas exigem o fluxo de conciliação correspondente. A mudança de início substitui os lembretes na fila e preserva o histórico de comunicação. Recorrência automática e aceite com participantes seguem em ensaios próprios.

O profissional pode escolher um intervalo de uma, duas ou quatro semanas a partir de um atendimento concluído. A agenda apresenta até três próximas datas no mesmo horário de Brasília, sinalizando conflitos e horários fora das janelas cadastradas. A escolha preenche o formulário. Cada visita exige um valor e a confirmação do acordo com o cliente. O servidor valida a reserva individual. A homologação com uma coorte e as integrações externas de deslocamento seguem em recortes próprios.

Na agenda, o profissional pode consultar a proposta de deslocamento de um atendimento da plataforma. A consulta reúne os trechos da cotação e as medições verificadas de cada trajeto no mesmo atendimento e ambiente. Ela mostra as regiões, a duração medida, o total autorizado para a pessoa que consulta e o primeiro vencimento entre a cotação e as medições. As cotações de ensaio são identificadas como simulação. Quando falta uma fonte válida ou a consulta falha, a agenda orienta a combinar o deslocamento manualmente. Reservas e aceites continuam na mobilidade. Os testes exercitam esse recuo e o vencimento com a agenda aberta. A homologação com um corredor, dados de campo e as autorizações de transporte seguem em O18.

### IA-07 · Projetos com vários serviços

**P3 · 18–30 dias-pessoa.** Produto, Engenharia e Operações. Uma mudança pode exigir desmontagem, transporte, montagem e limpeza, com responsáveis e horários distintos. Reusar pedido, orçamento e agenda unitários. Depende da maturidade de IA-01/02/06, volume de demanda composta e oferta suficiente em cada etapa. Transporte depende dos portões da modalidade contratada.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-07.1 | Produto e Engenharia · 8–13 d | Decompor projeto em serviços com dependências explícitas e sequência editável. Simular caso completo e validar que cada serviço preserva escopo, preço, responsável, horário e aceite próprios. |
| IA-07.2 | Engenharia, Operações e QA · 10–17 d | Consolidar acompanhamento e informar as partes autorizadas sobre atrasos e alterações. Exigir confirmação de cada contratação e novo aceite quando a mudança o exigir. Testar atraso e cancelamento parcial sem duplicar compromissos. |

**Medição e liberação.** Projetos iniciados, serviços aceitos por projeto, conclusão integral, atrasos, retrabalho e custo de coordenação. Começar com coordenação humana em uma jornada. Pausar a entrada de novos projetos diante de oferta insuficiente ou falha em propagar mudanças.

O [ensaio transacional com dados fictícios](../../supabase/tests/database/216_project_service_acceptance.test.sql) usa três serviços. A montagem depende da desmontagem, e o reparo de uma maçaneta segue em paralelo. Diante de um atraso informado por Operações, o cliente cancela somente a montagem que ainda está sem pagamento. Novo escopo, preço e horário passam por outro aceite. A coordenação da sequência e o aviso do atraso são tratados como decisões humanas no ensaio.

Em **Meus pedidos**, o cliente pode organizar etapas num rascunho da sessão do navegador. Cada etapa pode depender de uma ou mais etapas anteriores. A ordem e a remoção respeitam essas dependências. O cliente pode associar um pedido próprio por etapa e consultar seu estado, inclusive quando cancelado. A criação, o orçamento e o aceite de cada pedido seguem no fluxo individual.

O plano também consulta o atendimento vinculado ao pedido da conta, com horário, estado e acesso à tela original. Uma etapa dependente pede revisão se a anterior for cancelada, contestada ou continuar aberta após o horário previsto. O plano compara os horários e sinaliza conflitos de sequência. Os testes exercitam atualização, cancelamento parcial, horário alterado, consultas restritas à conta e falha de leitura. A revisão é feita pelo cliente ou por Operações.

O cliente pode salvar o plano na conta e abri-lo em outro dispositivo. A gravação exige a revisão de origem. Se outra edição já estiver salva, o servidor preserva a versão da conta e o navegador mantém o rascunho para conferência. O plano inclui apenas as etapas e as referências válidas da conta. A exportação inclui o plano e a exclusão da conta o remove.

Ao identificar uma etapa que precisa de revisão, o cliente pode confirmar um aviso no próprio atendimento. O profissional e o cliente veem o pedido de revisão do horário. O aviso contém apenas a referência do atendimento e a hora em que foi registrado. Ele é único por atendimento ativo e é removido quando o horário muda ou o atendimento é encerrado. A confirmação valida a revisão do plano e o horário vigente. Os testes cobrem escopo por participante, repetição e cancelamento parcial. As métricas e a homologação com Operações e participantes seguem em aberto.

#### Indicadores operacionais de IA-07

A [consulta de indicadores](projetos-indicadores.sql) devolve uma fotografia dos planos salvos de dois ou mais serviços. Pode ser limitada à coorte e excluir contas de ensaio de clientes e prestadores. Quando um plano tem atendimento vinculado a um prestador da lista de ensaio, o plano inteiro sai dos totais para preservar o denominador. A saída não inclui identificadores.

O aceite usa os eventos dos atendimentos de cada pedido. Um plano está integralmente concluído nessa fotografia se todas as etapas têm um único atendimento vigente e ele está concluído ou liberado. Cancelamentos e vínculos com múltiplos atendimentos vigentes aparecem em contagens próprias. Horário vencido indica uma etapa com compromisso ainda aberto no corte. A substituição exige cancelamento anterior e um novo atendimento aceito para o mesmo pedido. Quando o recorte não contém planos, a média de etapas com aceite fica sem denominador.

O banco guarda o plano atual, inclusive quando foi reordenado. Ele ainda não mede início histórico do plano, atraso efetivo em campo, retrabalho entre pedidos diferentes ou custo de coordenação. Na homologação, Operações registra início, horários observados, retrabalho confirmado e tempo de coordenação no recorte privado da coorte. O ensaio da consulta usa dados fictícios e cobre recorte vazio, exclusão de contas, conclusão, prazo vencido, cancelamento e substituição.

**Linha de base hospedada em 03/12/2026.** A [publicação do Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47141815625) aplicou as duas migrações de IA-07. A conferência confirmou as tabelas de planos e avisos e as funções para salvar o plano e publicar o aviso. Às 16h24 UTC, a consulta agregada retornou zero planos, zero etapas e média de aceites sem denominador. A leitura de conferência também encontrou zero avisos e zero atendimentos. Este corte registra o estado inicial do banco. O aceite segue condicionado à jornada hospedada com participantes e Operações, com medição de atraso, retrabalho e custo de coordenação. [GUI-150](https://linear.app/guilherme-capel/issue/GUI-150/ia-07-avaliar-projetos-com-varios-servicos)

### IA-08 · Resumos da linha de Cuidado

**Prioridade condicionada · 7–12 dias-pessoa.** Operações de Cuidado, Engenharia, Privacidade e QA. Famílias precisam acompanhar a rotina e localizar relatórios. Reusar [`care-summary`](../../supabase/functions/care-summary/), [`WeekSummary`](../../components/cuidado/WeekSummary.tsx) e [manual do Cuidado](06-manual-do-cuidado.md). Depende de IA-00 no recorte de Cuidado, aceite da operação, revisão jurídica/privacidade e permissão por domicílio.

| Tarefa | Papel e esforço | Incremento e evidência de aceite |
|---|---|---|
| IA-08.1 | Engenharia e Privacidade · 4–7 d | Vincular fatos a relatórios originais acessíveis, indicar incluídos, ausentes e omitidos e respeitar revogação, retenção e exclusão. Testar acesso por domicílio e saída sem diagnóstico, prescrição ou avaliação clínica. |
| IA-08.2 | Operações de Cuidado e QA · 3–5 d | Validar fidelidade com usuários autorizados da operação. Conferir que é possível abrir a fonte, entender as limitações e ler relatórios quando o resumo estiver desligado. |

**Medição e liberação.** Uso por domicílio elegível, tempo para localizar informação, fidelidade, omissões sinalizadas e correções. Liberação exclusiva da linha, após revisão de dados e do conteúdo. Pausar diante de fato material incorreto, conteúdo clínico ou acesso indevido.

**Revogação durante a geração.** Antes de devolver o resumo, o servidor confere novamente o consentimento e o acesso ao domicílio. Se o acesso terminar enquanto o fornecedor responde, a função descarta o resultado e registra apenas o desfecho e os metadados do ensaio. A revogação impede novas chamadas. A conferência final bloqueia a entrega de um resumo já gerado, cujo envio ao fornecedor pode ter ocorrido antes da revogação. Quando o domicílio sai da lista carregada, a tela descarta o resumo exibido e invalida a consulta em andamento. Uma resposta atrasada é ignorada mesmo que o domicílio volte à lista. Se o acesso for restabelecido, a pessoa pode pedir um novo resumo. Os testes usam relatórios sintéticos. O aceite com participantes autorizados e a conferência das fontes seguem no [GUI-153](https://linear.app/guilherme-capel/issue/GUI-153/ia-08-validar-resumos-nao-clinicos-de-cuidado).

**Relatórios usados.** A resposta vincula os relatórios incluídos no resumo ao detalhe de cada plantão. Cada trecho referencia de um a três relatórios. O servidor confere os números de fonte e relê os relatórios com a sessão da família antes de devolver o texto. Se um relatório for retirado ou editado nesse intervalo, o resumo gerado é descartado. A amostra sintética valida os vínculos. O aceite de fidelidade exige comparar o texto e os relatórios com participantes autorizados.


#### Ensaio de fidelidade do resumo

O [ensaio local](../../scripts/audit-care-summary-fidelity.mjs) executa a preparação de quatro plantões fictícios e o validador de saída usado por `care-summary`. A entrada contém dois relatórios numerados, um omitido pela triagem e um ausente. O ensaio usa respostas preenchidas à mão e roda com `node scripts/audit-care-summary-fidelity.mjs` em `apps/web`.

| Revisão de mesa | Casos | Resultado do validador |
|---|---|---|
| Afirmação sustentada pela fonte citada | Paráfrase de dois relatórios, negação preservada e horário registrado | 3 de 3 aceitas |
| Afirmação sem sustentação na fonte citada | Negação invertida, horário alterado, fonte válida trocada, visita inventada e contagem incorreta | 5 de 5 aceitas na validação estrutural |
| Texto ou referência incompatível | Número de relatório indisponível, referência vazia, nome conhecido e termo clínico | 4 de 4 rejeitadas |

O resultado local mede o comportamento das verificações para respostas construídas. O fornecedor e a frequência de erros com participantes exigem medição própria.

Na homologação de IA-08.2, o revisor compara cada afirmação com os relatórios citados. Para cada afirmação factual, registra se a fonte a sustenta, se o relatório contradiz o texto ou se a afirmação extrapola os registros. Conta as sustentadas sobre o total verificado e informa o denominador. Omissões sinalizadas, afirmações contraditas, referências sem sustentação e solicitações de correção recebem contagens próprias. Operações mede também se a pessoa consegue abrir o original e o tempo para localizar a informação por resumo e por leitura direta, com as mesmas tarefas de comparação.

A evidência de participantes fica no recorte de QA autorizado, com controle de acesso. O registro de revisão recebe contagens agregadas e referência restrita. Aplicar a pausa já prevista em IA-08 diante de erro material, conteúdo clínico ou acesso indevido. A homologação segue após o aceite da linha Cuidado e a revisão de privacidade. [GUI-121](https://linear.app/guilherme-capel/issue/GUI-121/p11-habilitar-o-ensaio-de-cuidado-com-parecer-e-seguro) · [GUI-153](https://linear.app/guilherme-capel/issue/GUI-153/ia-08-validar-resumos-nao-clinicos-de-cuidado)


## Sequência e caminho crítico

| Fase | Incremento | Esforço em dias-pessoa e condição de entrada |
|---|---|---|
| A | IA-00, IA-01, IA-02.1 e preparação/ensaio do piloto | 26–45 incluindo IA-00.4 para preparação, QA de ponta a ponta e usabilidade. Inclui uma região e até duas categorias com oferta. |
| B | IA-02.2 e IA-03 | 15–27 após o ensaio da proposta e diagnóstico da busca. Carteira própria e diagnóstico podem avançar em paralelo. |
| C | IA-04 e IA-05 | 20–36 se mídia ou suporte forem gargalos medidos e cada iniciativa tiver sua própria autorização. |
| D | IA-06 e IA-07 | 32–55 após volume e maturidade dos fluxos relevantes. Agenda e recorrência podem avançar antes de integrações externas de transporte. |
| Cuidado | IA-08 | 7–12 com O08 e os portões da própria linha, em calendário independente. |

Caminho crítico de A: acesso autorizado e critérios de dados → IA-00.1/00.2 → integração de IA-01 e evolução de IA-02.1 em paralelo → teste conjunto com sessão/permissões reais de teste → IA-00.4 (usabilidade, oferta e revisão do portão) → coorte limitada. IA-00.3 deve estar concluída antes da coorte. Com duas pessoas de engenharia e QA/Produto parciais (capacidade efetiva agregada de 6–8 dias-pessoa/semana), prever **5–9 semanas** para preparar e iniciar o piloto, incluindo sequenciamento e revisão. Com capacidade de 3–4 dias-pessoa/semana, **8–16 semanas**. Aguardos externos e janela posterior de observação ficam à parte. As 6–8 semanas anteriores servem como referência de um piloto limitado. Capacidade e datas ainda precisam ser confirmadas.

Ordem de início registrada na abertura da fase A. Os aceites ainda pendentes estão no [registro de execução](#registro-de-execução-e-próximos-aceites).

1. **IA-00.1** · inventariar configuração por ambiente e executar validação autorizada de request/quote com casos registrados.
2. **IA-00.2** · especificar e implantar metadados, cotas e conciliação no ambiente de teste.
3. **IA-01.1** · ligar `/pedido` ao assistente, com perguntas limitadas, revisão e alternativa manual.
4. **IA-02.1** · evoluir o rascunho e ensaiar revisão e compartilhamento de propostas para marketplace e cliente próprio.
5. **IA-00.3** · comprovar controles de coorte e pausa e executar, com **IA-01.2**, o aceite integrado e o portão técnico de O08.

## Entrega técnica da fase A

A implementação proposta cobre o rascunho editável em `/pedido`, a proposta assistida no pedido do marketplace e o orçamento para cliente próprio. O marketplace continua com proposta e aceite autenticados, vinculados ao pedido original. O link compartilhável leva o cliente ao próprio pedido. Na carteira própria, o prestador usa o orçamento por link já existente. A IA só preenche campos editáveis. Cada envio continua dependendo da ação do profissional ou do cliente.

| Tarefa | Evidência e pendência |
|---|---|
| IA-00.1 | Inventário de código e publicação em O14. O GitHub lista somente o ambiente `production` e a conexão Supabase mostra apenas esse projeto ativo do WorkEasy. O responsável informou ter executado a homologação com a Anthropic real e aprovado até US$ 10. Faltam o registro da execução, a revisão, os resultados por função e o consumo medido. O teto do ensaio isolado permanece em US$ 0,10. |
| IA-00.2 | O servidor reserva cada tentativa antes de enviar, mede latência, tokens e desfecho, estima custo e acompanha exibição, aplicação, rejeição e edição sem registrar texto. A conciliação com fatura e o uso dos eventos de negócio de O08 em campo exigem homologação e observação próprias. |
| IA-01.1/01.2 | O formulário pede consentimento, recebe categoria do catálogo e trecho literal da descrição, rejeita resumo que não corresponda ao trecho e oferece o modo manual. A revisão pode mostrar uma pergunta opcional de um conjunto fechado quando a descrição deixa uma lacuna relevante. O formulário permite revisão e exige confirmação no fluxo habitual. Os ensaios usam dados fictícios. A sessão com OTP no ambiente hospedado ainda exige evidência de GUI-116. |
| IA-02.1 | A jornada do prestador reaproveita preços escolhidos, dá destaque às dúvidas que precisam de resposta e preserva a cobrança e o aceite de cada origem. O roteiro de testes cobre a jornada do marketplace e o orçamento existente para carteira. |
| IA-00.3/00.4 | A migração mantém as duas assistências fora do piloto sem habilitação e coorte vigente. O desligamento é independente por função. O ensaio automatizado usa fornecedor substituto. A [preparação de IA-00.4](08-metricas-e-portoes.md#roteiro-de-aceite-da-fase-a) registra a oferta observada, os cenários de usabilidade e a evidência que falta para decidir sobre exposição. |

O registro de execução acima identifica o CI e as publicações que levaram a fase A ao ambiente hospedado. Homologação com o fornecedor e decisão de ativação ainda exigem suas próprias provas.

O [relatório da fase A](ia-fase-a-indicadores.sql) reúne as últimas 24 horas por assistente. Com acesso administrativo de leitura, execute a consulta no ambiente da coorte e consolide os agregados antes do expurgo. A saída inclui tentativas, desfechos, tarefas com tentativa, uso de sugestões, p95 de latência e custo estimado conhecido em micros de dólar. Tokens e custos ausentes têm contagens próprias. O consumo de uma conta apagada ainda pode aparecer no agregado sem vínculo à conta. A consulta mede apenas tentativas admitidas. Conclusão, abandono e custo por serviço dependem das fontes de O08 e da conciliação com o fornecedor.

O [ensaio ponta a ponta](../../scripts/e2e-functions.mjs) usa contas descartáveis e fornecedor simulado para pausar pedidos e orçamentos de forma independente. Com o fornecedor indisponível, o teste exige uma tentativa por função, registra o erro sem valores de consumo e confirma a gravação manual de um pedido e de um orçamento. Proposta e link já compartilhados continuam acessíveis. A conferência com o fornecedor real e com participantes autorizados permanece pendente.

### Permissões da jornada de IA

Recorte da [auditoria #61](https://github.com/drguilhermecapel/Work-Easy/issues/61). Conferência de catálogo em produção em 29/11/2026, com releitura das quatro RPCs da fase A em 2/12, em modo de leitura. A coluna de teste aponta para a cobertura existente na revisão do [PR #80](https://github.com/drguilhermecapel/Work-Easy/pull/80).

| Entrada | Acesso e regra | Evidência |
|---|---|---|
| `open_requests_for_me`, `accept_proposal` | Produção concede EXECUTE a `authenticated` e `service_role`. A lista valida elegibilidade e bloqueios. O aceite verifica a titularidade do pedido. | [Marketplace](../../supabase/tests/database/04_marketplace.test.sql), [propostas](../../supabase/tests/database/50_proposal_integrity.test.sql) e [bloqueios](../../supabase/tests/database/120_pilot_reports_blocks_metrics.test.sql). |
| `get_quote_by_token`, `respond_quote` | Produção concede EXECUTE também a `anon` para o destinatário do orçamento por link. O token identifica o orçamento compartilhado. A resposta valida o estado e o preço exibido. | [Orçamento por link](../../supabase/tests/database/07_quotes_reviews.test.sql) e [guardas de aceite](../../supabase/tests/database/70_quote_accept_guards.test.sql). |
| `take_assist_quota` | Produção restringe EXECUTE a `service_role`. A janela de consumo é por conta. | [Janela de cota](../../supabase/tests/database/122_assist_quota_sliding_window.test.sql). |
| `ai_pilot_available`, `record_ai_pilot_event` | Produção concede EXECUTE a `authenticated` e `service_role`, com `search_path` vazio. Ambas usam `auth.uid()` para limitar a operação à própria conta. | [Coorte e isolamento](../../supabase/tests/database/213_ai_pilot.test.sql) e [ensaio Edge](../../scripts/e2e-functions.mjs). |
| `begin_ai_pilot_call`, `finish_ai_pilot_call` | Entre os papéis da API, produção concede EXECUTE apenas a `service_role`, com `search_path` vazio. Ambas verificam esse papel internamente. | [Cota, isolamento e retenção](../../supabase/tests/database/213_ai_pilot.test.sql) e [ensaio Edge](../../scripts/e2e-functions.mjs). |

Repetir o inventário no ambiente da revisão antes de expor a coorte e confrontar os resultados com o ensaio autenticado. Este recorte registra as RPCs usadas pela jornada e mantém a auditoria geral na issue #61.
