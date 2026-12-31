# O18 · Pacote de ativação do primeiro turno

**Comece pelo [O34](34-abrir-as-corridas.md),** a versão curta, com a conta, os portões e os textos prontos. Este documento guarda o detalhe de cada ato.

**Acompanhamento de 29/11/2026:** [O19](19-fechamento-de-engenharia.md) registra a entrega de engenharia e a distinção entre código publicado, aceite técnico e ativação comercial. As referências de versão e placar do parágrafo seguinte são a linha de base desta v1; os atos externos abaixo continuam exigindo evidência própria.

**Versão 1 de 28/11/2026.** Este pacote reúne os atos externos que faltam para o primeiro turno autorizado da rede direta de motoristas do WorkEasy. O código está na `main` (`8982a87`). Tudo continua desligado no ambiente `live`. O placar O17 está em **0/47** critérios técnicos e em **0/25** critérios locais por jornada. O orçamento autorizado é R$ 0. Nenhum item deste pacote autoriza viagem, cobrança ou despesa. [O17 · Piloto em São Paulo](17-paridade-funcional-de-mobilidade.md#piloto-em-são-paulo-e-abertura-de-outra-praça) · [D14](../DECISOES.md#d14-rede-direta-de-motoristas-e-comissão-recorrente-de-10) · [Próximos atos externos de O16](16-rede-propria-de-motoristas.md#próximos-atos-externos)

[Resumo](#1-resumo-dos-atos-externos) · [Atos](#2-checklist-por-ato) · [Ensaio em aparelhos](#3-roteiro-do-ensaio-em-aparelhos-físicos) · [Primeira corrida](#4-runbook-da-primeira-corrida-real) · [Placar](#5-registro-no-placar-o17)

**Como ler.** O primeiro turno usa o automóvel econômico, um corredor de São Paulo, uma janela e o Pix homologado. Há duas jornadas: corrida avulsa e corrida vinculada a atendimento. Cada jornada tem 25 critérios locais: PAR-101 a 107, PAR-201 a 203, PAR-206 e 207, PAR-301 a 308, PAR-401, PAR-402 e PAR-406 a 408. Este pacote não cria regra nova. Quando um fato jurídico, de seguro ou do PSP não consta do repositório, o texto diz quem deve confirmá-lo.

## 1. Resumo dos atos externos

| Ato | Responsável | Pré-requisitos | Evidência que encerra | Desbloqueia | Documento de base |
|---|---|---|---|---|---|
| A1 · Credenciamento e enquadramento municipal (CMUV) | Jurídico e representante legal | Pessoa jurídica, objeto social compatível, instrumento de representação | Aprovação publicada no Diário Oficial com pessoa jurídica e território. Protocolo sozinho não basta | Pré-condição dos 25 critérios das duas jornadas. Prova local de PAR-201, PAR-301 e PAR-406 | [Habilitação em São Paulo](../juridico/13-rede-direta-de-motoristas.md#habilitação-em-são-paulo) · [Minuta ao CMUV](../juridico/14-minutas-rede-direta.md#à-equipe-de-credenciamento-do-cmuv) |
| A2 · Seguro | Operações e Jurídico | A1 em curso, corredor e modalidade definidos | Apólice com coberturas, exclusões, território, condutores, passageiros e canal de sinistro | PAR-304. Condição de PAR-201 e PAR-301 | [Minuta à seguradora](../juridico/14-minutas-rede-direta.md#à-seguradora-ou-corretora-autorizada) |
| A3 · Contratos e minutas | Jurídico, Financeiro e representante legal | Minutas revisadas. Nenhuma foi enviada | Termo de adesão do motorista com os 10%, contrato do PSP e termos publicados | PAR-202, PAR-401, PAR-402, PAR-406 a 408 | [Minutas](../juridico/14-minutas-rede-direta.md) · [Termos do motorista](../juridico/13-rede-direta-de-motoristas.md#termos-do-motorista-para-revisão) |
| A4 · Homologação no Asaas com credenciais próprias | Financeiro, Infraestrutura e Engenharia | A3 (contrato do PSP), conta de produção aprovada | Resultado do teste do PSP arquivado, carteiras e pagadores conferidos, liberação financeira com referência e validade | PAR-402, PAR-406, PAR-407, PAR-408. Base de PAR-206 e PAR-401 | [Pix, split e conciliação](../arquitetura/asaas-producao-corridas.md) · [Sandbox](../arquitetura/asaas-sandbox-corridas.md) |
| A5 · Testes em aparelhos físicos | Mobile, QA, Operações e Privacidade | Builds assinados, chaves FCM/APNs de homologação, aparelhos Android e iOS | Registro por aparelho, SO, revisão e horário em O14 | PAR-101, PAR-105, PAR-201 a 203, PAR-301 a 303, PAR-305 | [O14](14-entrega-multiplataforma.md) · [Nativo](../arquitetura/nativo.md#rede-de-motoristas-d14-27112026) · [Ensaio do motorista](17-ensaio-motorista.md) |
| A6 · Escala de plantão titular e suplente | Operações | Duas pessoas com perfil de operação ativo, canal de trabalho testado | Escala até o último retorno e referência do teste do canal | PAR-303, PAR-307. Condição de PAR-105 e PAR-107. REDE-06 | [Plantão humano](../RUNBOOKS.md#plantão-humano-e-protocolos-da-rede-direta) |
| A7 · Capital de giro e teto de gasto | Finanças e dono | Modelo de caixa revisado, custos do plantão e do seguro conhecidos | Teto aprovado por escrito, com período e compromissos externos | Condição de abertura de todos os critérios. PAR-407 e PAR-408 | [Portões da rede direta](08-metricas-e-portoes.md#rede-direta) · [Modelo financeiro](09-modelo-financeiro.md) |
| A8 · Confirmação do financeiro em DD120 e DD124 | Financeiro | Validação do dono em 28/11/2026 | Resposta escrita do financeiro sobre os pontos em aberto de cada DD | PAR-606 e PAR-506. Fora dos 25 critérios do primeiro turno | [Decisões delegadas](../DECISOES.md) |
| A9 · Primeira corrida real | Operações, Finanças e representante legal | A1 a A7 encerrados e ato de liberação do turno | Corrida concluída, Pix recebido, split e comissão conciliados em centavos, recibo emitido | Provas que dependem da primeira viagem. Data no resultado de disponibilidade comercial | [O17 · Piloto](17-paridade-funcional-de-mobilidade.md#piloto-em-são-paulo-e-abertura-de-outra-praça) · [Runbook](../RUNBOOKS.md#rede-direta-de-motoristas) |

A ordem sugerida é A1, A2 e A3 em paralelo, depois A4 e A5, depois A6 e A7, e por fim A9. A8 corre em paralelo e não bloqueia o primeiro turno.

### Caminho crítico (plano de 21/12/2026, pacote LO-03)

Prazos contam a partir de 04/01/2027 (atos com terceiros, seção 7 do [plano](26-plano-leigo-corrida-mundo.md)). "Desconhecido" quer dizer que não há valor no repositório; a coluna seguinte diz quem traz a cotação e até quando. Nenhum contato comercial com operadoras de aplicativo faz parte deste caminho: o aceite de D17 em 13/12/2026 não o autoriza.

| Ordem | Ato | Responsável | Depende de | Prazo-alvo | Custo | Quem traz o custo, até quando |
|---|---|---|---|---|---|---|
| 1 | A1 · CMUV, com Selo de Acessibilidade Digital (LO-16) | Representante legal e advogado | CNPJ (LO-08) | Pedido protocolado 2 semanas depois do CNPJ; deferimento sem prazo conhecido | Desconhecido (taxa e prazo não constam no repositório) | Advogado, na resposta ao pacote [15](../juridico/15-pacote-enxuto-para-parecer.md) |
| 1 | A2 · Seguro | Dono e corretor | Corredor e modalidade (já definidos: carro econômico, uma zona) | 3 cotações até 01/02/2027 | Desconhecido (prêmio sem referência) | Dono, com 3 corretoras, até 01/02/2027 |
| 1 | A3 · Contratos (termo do motorista com 10%, contrato com o PSP, termos publicados) | Advogado | Pacote 15, perguntas 1, 2 e 12 | Minutas revisadas 6 semanas depois do envio do pacote | Dentro dos honorários do parecer (R$ 4 mil a 20 mil, sem cotação, fora do teto) | Dono, ao contratar o advogado, até 04/01/2027 |
| 2 | A4 · Homologação Asaas com credenciais próprias | Dono abre a conta; agente roda o roteiro | CNPJ e A3 (contrato do PSP) | Pedido no dia em que a conta de pessoa jurídica abrir; prazo por escrito do gerente | R$ 0, fora a tarifa de Pix (cerca de R$ 1,99 por recebimento, a confirmar na conta) | Conhecido |
| 2 | A5 · Testes em Android e iPhone físicos | Dono e agente | Android de ensaio (DM-02); conta Apple | Android nas semanas 6 a 8; iPhone depois | Google US$ 25 uma vez; Apple US$ 99 por ano; Android de entrada cerca de R$ 700 ou emprestado | Conhecido |
| 3 | A6 · Plantão titular e suplente | Dono e segunda pessoa (LO-12) | Segunda pessoa nomeada | Antes da Fase 5 | Desconhecido (remuneração da segunda pessoa) | Dono, até o ponto de controle da semana 10 |
| 3 | A7 · Capital de giro, teto e piso por hora do motorista | Dono | A2 e A6 com valor | Antes da Fase 5 | Proposta de até R$ 5.000 brutos em 4 semanas; autorizado hoje R$ 0 | Dono decide por escrito |
| 4 | A9 · Primeira corrida real | Operação, finanças e representante legal | A1 a A7 encerrados | Sem data prometida | Dentro do teto de A7 | — |

**Minutas prontas para enviar na semana 1** ([14](../juridico/14-minutas-rede-direta.md)). As que pedem CNPJ saem quando ele existir; anote a data de cada envio aqui.

| Minuta | Para | Precisa de CNPJ? | Enviada em | Resposta em |
|---|---|---|---|---|
| Consulta de credenciamento | CMUV | Não para a consulta; sim para o pedido | | |
| Consulta comercial e de conformidade | Asaas (PSP) | Sim, para a conta de pessoa jurídica | | |
| Pedido de cotação | Seguradora ou corretora | Não para a consulta | | |

## 2. Checklist por ato

As tabelas de liberação ficam no banco, no esquema `private`, e são gravadas pela tela **Liberação do turno**, em `/admin/corridas/liberacao` (migrações `20261128100701` a `20261128100703`, decisão DD132). A tela cobre áreas do corredor, modalidades da praça, chaves da rede, seguro do corredor, plantão titular e suplente, PSP com a liberação financeira e meios de pagamento. A regra é de quatro olhos: ligar ou ampliar algo no ambiente real é uma proposta de um administrador financeiro, que só vale quando outro administrador financeiro ativo aprova, vendo o antes e o depois. Quem propõe não aprova. A proposta vence em 72 horas, e a aprovação confere de novo todas as regras. Desligar, encurtar ou revogar vale na hora, por um administrador, com motivo e auditoria; dá para desligar só o despacho ou só a cobrança de uma área ou da rede, e encurtar a validade sem desligar. Se quem propôs deixar de ser administrador financeiro ativo, a proposta é retirada e não pode ser aprovada. Toda proposta leva a referência da evidência arquivada e uma validade de no máximo 24 meses. Referência que começa com ficticio, fictício, ensaio, test ou teste é recusada, sem diferença de acento ou maiúscula. Pelo backend fica só o que a tela não cobre: `private.ride_deployment`, as rotas e áreas da praça em `live`, e os pagadores e carteiras de motorista gravados pelo cadastro no Asaas. Toda referência gravada (`*_ref`) aponta para o documento arquivado no repositório restrito. Não gravar dados pessoais nesses campos. [Minutas, guarda e referências](../juridico/14-minutas-rede-direta.md)

### A1 · Credenciamento e enquadramento municipal (CMUV)

1. Jurídico revisa a [minuta ao CMUV](../juridico/14-minutas-rede-direta.md#à-equipe-de-credenciamento-do-cmuv) e confere pessoa jurídica e instrumento de representação.
2. O representante legal decide o envio. Canal publicado: o e-mail de credenciamento citado na minuta.
3. Jurídico protocola o pedido com o formulário do Anexo I e os documentos do art. 4º da Resolução CMUV 1. Conferir a redação vigente, inclusive os dispositivos atingidos pela ADI citada em [juridico/13](../juridico/13-rede-direta-de-motoristas.md#habilitação-em-são-paulo).
4. Jurídico obtém a lista vigente de requisitos do condutor e do veículo (CONDUAPP ou CONDUTAX, CSVAPP, CNH com EAR, CRLV, vistoria). A forma de comprovar cada um deve ser confirmada com DTP/CMUV antes de pedir documentos pessoais.
5. Jurídico registra a resposta da DAF sobre o canal de homologação, o leiaute, o fechamento mensal e o recebimento das remessas. Os arts. 4º e 35 do Decreto 56.981/2016 e o art. 7º e Anexo II da Resolução CMUV 1/2016 constam na [conferência das remessas à Prefeitura](../juridico/13-rede-direta-de-motoristas.md#remessas-à-prefeitura).
6. Operações confere cada motorista e cada veículo com fonte, validade e revisor.
7. Jurídico confirma com CMUV e CPA Digital como apresentar a certificação de acessibilidade da plataforma. Produto e QA preparam o diagnóstico e a avaliação das jornadas e arquivam o Certificado Oficial com sua abrangência e validade. [Selo de Acessibilidade Digital](../juridico/13-rede-direta-de-motoristas.md#selo-de-acessibilidade-digital)

**Evidência a arquivar.**

| Documento | Quem assina ou emite | Validade |
|---|---|---|
| Publicação do deferimento no Diário Oficial | Prefeitura de São Paulo | Vigência, manutenção e renovação a confirmar com o CMUV (Jurídico) |
| Protocolo do requerimento | CMUV | Só indica análise. Não libera o turno |
| Selo de Acessibilidade Digital e Certificado Oficial da plataforma | SMPED, por meio da CPA Digital | Vigência e abrangência do certificado emitido |
| Parecer de enquadramento do corredor e da modalidade econômica | Jurídico | Até mudança do ato municipal ou do corredor |
| Ficha de habilitação por motorista e por veículo | Operações de motoristas, com revisor independente | Data de vencimento de cada comprovante |

**O que conferir no produto.**

- Em `/admin/corridas`, seção **Revisão de motoristas**: aprovar o motorista com validade (`ride_review_driver`) e decidir o dossiê (`ride_decide_dossier`). Motorista pendente ou veículo vencido não recebe oferta. [Dossiê](../arquitetura/dossie-de-motoristas.md)
- Em `/admin/corridas/liberacao`, painel **Áreas do corredor** (`private.ride_area_authorizations`): uma linha por área do corredor com `legal_ref`, `privacy_ref`, `ops_ref` e `until_at`. As chaves `quote_enabled`, `dispatch_enabled` e `monetization_enabled` só mudam no ato de liberação do turno (A9), por proposta aprovada por outro administrador.
- No mesmo console, painel **Modalidades da praça** (`private.ride_market_modalities`): a modalidade econômica passa a `authorized` só por proposta aprovada, com `authorization_ref` e `valid_until`.

**Regra de parada.** Sem publicação do deferimento, nada avança para `live`. Indeferimento, exigência nova ou dúvida sobre a redação vigente suspendem o recrutamento para viagens pagas. Jurídico registra o motivo e a data.

### A2 · Seguro

1. Operações e Jurídico revisam a [minuta à seguradora](../juridico/14-minutas-rede-direta.md#à-seguradora-ou-corretora-autorizada).
2. Pedir proposta que discrimine acidentes pessoais de passageiros, danos a terceiros e cobertura do motorista, quando aplicáveis.
3. Confirmar por escrito a cobertura em espera, aproximação, embarque, viagem, cancelamento e desembarque, em veículos de terceiros e trechos sucessivos.
4. Confirmar inclusão, suspensão e renovação por motorista e veículo, e o canal de sinistro dentro e fora da janela de suporte.
5. Abrir um sinistro de treinamento com protocolo aceito pela seguradora (aceite de PAR-304).
6. Publicar cobertura, exclusões, território e vigência antes de oferecer a viagem.

**Evidência a arquivar.**

| Documento | Quem assina ou emite | Validade |
|---|---|---|
| Apólice ou certificado com coberturas, limites, exclusões e território | Seguradora autorizada | Vigência da apólice |
| Comprovante de inclusão de cada motorista e veículo | Seguradora ou corretora | Vigência individual |
| Protocolo do sinistro de treinamento | Seguradora | Registro único do ensaio |
| Aprovação interna da apólice | Operações e Jurídico | Até a renovação |

Coberturas, capitais e custos não constam do repositório. A seguradora informa esses valores. Jurídico confere.

**O que conferir no produto.**

- Em `/admin/corridas/liberacao`, painel **Seguro do corredor** (`private.ride_safety_policies`, ambiente `live`, por sentido do corredor), por proposta aprovada por outro administrador; encerrar ou encurtar a apólice vale na hora. A referência da evidência vira `approval_ref`, e a validade fecha o `period`. Campos: `insurer`, `coverage`, `exclusions`, `territory`, `claim_channel`, `approval_ref`, `period`, `reply_minutes` e `emergency_number`.
- Em `/admin/corridas`, seção **Ocorrências do plantão**: o caso de treinamento aparece e pode ser encerrado.

**Regra de parada.** Sem apólice vigente para o motorista, o veículo e o corredor, o motorista não entra na escala. Apólice vencida ou suspensa no turno interrompe novas ofertas daquele motorista.

### A3 · Contratos e minutas

1. Jurídico fecha os [termos do motorista](../juridico/13-rede-direta-de-motoristas.md#termos-do-motorista-para-revisão) com a comissão de 10% sem teto, pactuada com o motorista (D14).
2. Financeiro envia a [consulta ao PSP](../juridico/14-minutas-rede-direta.md#à-equipe-comercial-e-de-conformidade-do-prestador-de-pagamentos) e registra a resposta, os custos completos e o procedimento de homologação.
3. Jurídico e Financeiro aprovam o contrato do PSP para o corredor, a modalidade, a comissão, o recebedor individual, a devolução proporcional e a titularidade da tarifa. [Liberação após aprovação](../arquitetura/asaas-producao-corridas.md#liberação-após-aprovação)
4. Jurídico confere a publicação dos termos de uso e da política de privacidade com razão social e CNPJ ([portões](../DECISOES.md#4-portões-para-ligar-o-que-está-desligado)).
5. Jurídico e o encarregado aprovam a tabela de temporalidade e o canal de direitos ([dados e guarda](../juridico/13-rede-direta-de-motoristas.md#dados-acesso-e-guarda)).
6. Financeiro e o contador definem quem emite recibo fiscal e quem recolhe tributos ([O16](16-rede-propria-de-motoristas.md#próximos-atos-externos)). O repositório não traz essa definição.

**Evidência a arquivar.**

| Documento | Quem assina | Validade |
|---|---|---|
| Termo de adesão do motorista, com versão | Motorista e representante legal | Versão vigente. Nova versão exige novo aceite |
| Contrato do PSP para a rede direta | Representante legal e PSP | Prazo do contrato |
| Termos e política de privacidade publicados | Representante legal | Versão publicada |
| Tabela de temporalidade aprovada | Encarregado e Jurídico | Até a revisão seguinte |

**O que conferir no produto.** Em `/corridas/motorista?completo=1`, o painel de ofertas mostra o repasse, a distância e a duração antes do aceite ([ensaio do motorista](17-ensaio-motorista.md#oferta-reserva-e-substituição)). Conferir que o valor bate com a tarifa menos os 10% do termo. O recibo do passageiro separa tarifa, adicionais e pagamento confirmado ([evidência do recibo](../juridico/13-rede-direta-de-motoristas.md#evidência-técnica-do-recibo)).

**Regra de parada.** Sem termo assinado, o motorista não recebe oferta paga. Sem contrato do PSP, A4 não começa.

### A4 · Homologação no Asaas com credenciais próprias

1. Infraestrutura cria a conta e as chaves dedicadas à rede direta, separadas das assinaturas, dos serviços e dos ensaios. [Liberação após aprovação](../arquitetura/asaas-producao-corridas.md#liberação-após-aprovação)
2. Infraestrutura publica `ride-live-checkout` e `ride-live-webhook` com token próprio e ativa a opção explícita do adaptador live, como descreve a [arquitetura](../arquitetura/asaas-producao-corridas.md).
3. Operação e Financeiro conferem no PSP a identidade de cada pagador e a carteira de cada motorista. A carteira do motorista é diferente da carteira da plataforma.
4. Financeiro grava o sentido do corredor, os pagadores, as carteiras e a liberação financeira com referência e validade.
5. Executar no PSP a homologação: aprovação, recusa, timeout, reentrega do webhook, credencial de outro ambiente e líquido insuficiente para o repasse (aceite de PAR-402).
6. Executar uma devolução parcial e uma devolução após repasse, conferindo o valor a recuperar do motorista (aceite de PAR-407).
7. Registrar titular, suplente e período de supervisão da conciliação.

**Evidência a arquivar.**

| Documento | Quem assina | Validade |
|---|---|---|
| Resultado da homologação do PSP, com ambiente, data e versão | Financeiro e Engenharia | Até mudança de conta, chave ou contrato |
| Diligência de cada carteira de motorista | Operação e Financeiro | `valid_until` da carteira |
| Liberação financeira | Financeiro | `until_at` da liberação |
| Extratos fictícios ou do teste fornecidos pelo PSP | PSP | Registro do teste |

Tarifas, prazos de liquidação e regras de chargeback do Asaas para esta conta não constam do repositório. Financeiro confirma com o PSP.

**O que conferir no produto.**

- Em `/admin/corridas/liberacao`, painel **PSP e liberação financeira**: `private.ride_live_psp_corridors` (contrato, carteira da plataforma, validade) e `private.ride_live_finance_release` (`enabled`, `evidence_ref`, `until_at`), por proposta aprovada por outro administrador. O console nunca grava chave de API nem segredo do PSP. `private.ride_live_psp_customers` e `private.ride_live_psp_wallets` seguem gravados pelo cadastro no Asaas.
- No mesmo console, painel **Meios de pagamento** (`private.ride_method_releases`): uma linha `pix` para o sentido do corredor no ambiente `live`, com `evidence_ref` e `validity`, que não pode passar da validade do sentido no PSP. Cartão e os demais meios seguem desligados neste console.
- Em **Corridas**, no trecho concluído: **Emitir fatura Pix** e **Consultar situação no Asaas**. Na visão da operação: **Ocorrências da cobrança** (`admin_ride_psp_reviews`).

**Regra de parada.** Cliente ou split divergente, duas cobranças na mesma referência ou situação desconhecida retiram o link de pagamento. Financeiro desliga a liberação financeira ou o sentido do corredor em `/admin/corridas/liberacao` para interromper novas emissões; o desligamento vale na hora, sem segunda aprovação. Chave ou token comprometidos seguem o passo 5 da [conciliação](../arquitetura/asaas-producao-corridas.md#conciliação-e-recuperação).

### A5 · Testes em aparelhos físicos

1. Mobile gera builds assinados para Android e iOS e provisiona as chaves FCM/APNs de homologação ([O16](16-rede-propria-de-motoristas.md#próximos-atos-externos)).
2. Mobile e Infraestrutura provisionam a conta de mapas com direitos de uso para o corredor.
3. QA executa o [roteiro da seção 3](#3-roteiro-do-ensaio-em-aparelhos-físicos) em pelo menos um Android e um iPhone físicos.
4. QA executa a lista de aparelho de [nativo.md, "Rede de motoristas (D14, 27/11/2026)"](../arquitetura/nativo.md#rede-de-motoristas-d14-27112026): permissão concedida e recusada, tela bloqueada, retorno ao app, perda de rede, posição desatualizada, sessão encerrada e troca de conta.
5. Privacidade confere no backend quem consulta a previsão e o ponto, o expurgo operacional e o recibo.

**Evidência a arquivar.**

| Documento | Quem assina | Validade |
|---|---|---|
| Registro de ensaio por aparelho: modelo, SO, revisão do app, SHA, horário e resultado | QA e Mobile | Vale só para aquela revisão do app |
| Conferência de acesso e expurgo | Privacidade | Vale para aquela revisão do backend |

**Onde fazer a prova.** Usar aparelhos físicos e um projeto Supabase exclusivo de homologação. O backend exige o valor `live` para receber posições e registrar dispositivos. O projeto do site publicado fica fora do ensaio. Seguir a [preparação do projeto e dos aparelhos](#preparação-do-projeto-e-dos-aparelhos) antes de iniciar as jornadas.

**Regra de parada.** Uma falha de tela bloqueada, de retomada ou de fim da coleta em qualquer sistema bloqueia o canal móvel daquele sistema. Build, emulador e cadastro de loja não substituem aparelho físico.

### A6 · Escala de plantão titular e suplente

1. Operações nomeia titular e suplente com perfil de operação ativo. As duas pessoas são diferentes.
2. A escala cobre toda a janela, até o último retorno previsto.
3. A equipe testa o telefone ou e-mail de trabalho e guarda a referência do teste.
4. Com os dados de Operações, um administrador financeiro propõe a escala e o canal em `/admin/corridas/liberacao`, painel **Plantão titular e suplente**, com nome público da equipe e horas em São Paulo. A referência do teste do canal é a evidência da proposta, e outro administrador financeiro ativo aprova.
5. Ensaiar acidente urgente, objeto perdido, dupla tentativa de assumir, troca de turno, falta de resposta e canal indisponível (aceite de PAR-307).
6. Ensaiar a assistência durante uma pausa de novas viagens (marco de O17).

**Evidência a arquivar.**

| Documento | Quem assina | Validade |
|---|---|---|
| Escala da janela com titular e suplente | Coordenação de Operações | Período da janela |
| Referência do teste do canal | Titular | Período da janela |
| Relatório do ensaio de plantão, com tempos reais | Operações | Até mudança da equipe ou do canal |

**O que conferir no produto.**

- Em `/admin/corridas/liberacao`, painel **Plantão titular e suplente**: `private.ride_coverage` (`lead_id`, `backup_id`, `period`) e `private.ride_support_channels` (`channel`, `address`, `team`, `verified_ref`). A visão `private.ride_staffed_channels` só lista a escala com dois administradores ativos.
- No trecho, **Pedir ajuda com o trecho** mostra equipe, contato e horário. Em `/admin/corridas`, a **Fila de ajuda das corridas** mostra os protocolos.

**Regra de parada.** Sem dois perfis ativos, janela que cubra a corrida e canal conferido, o servidor bloqueia a contratação real e a atribuição ([plantão](../RUNBOOKS.md#plantão-humano-e-protocolos-da-rede-direta)). Sem pessoal para o retorno, suspender novos despachos (PAR-307).

### A7 · Capital de giro e teto de gasto

1. Finanças revisa a aba `D14 Caixa` do [modelo financeiro](09-modelo-financeiro.md) com os custos reais de plantão, seguro e PSP.
2. Finanças propõe o teto. A proposta de O08 é de até R$ 5.000 brutos em quatro semanas, incluindo equipe e compromissos futuros. A autorização corrente é R$ 0 ([portões](08-metricas-e-portoes.md#rede-direta)).
3. O dono aprova o teto por escrito, com período e compromissos externos.
4. Operações e Dados fixam o piso líquido por hora online do motorista antes da primeira oferta.
5. Finanças grava o orçamento do piloto no backend.

**Evidência a arquivar.**

| Documento | Quem assina | Validade |
|---|---|---|
| Aprovação do teto e do período | Dono | Período do piloto |
| Plano de capital de giro | Finanças | Período do piloto |
| Protocolo com piso por hora, hipótese e grupo comparável | Dados e Operações | Congelado antes da oferta |

**O que conferir no produto.** No backend, `private.ride_pilot` (`period`, `approved_ref`, `budget_cents`, `external_commitments_cents`, `frozen`). Cada trecho reserva o preço autorizado no teto antes do despacho. O servidor recusa com `ride_pilot_budget` quando o teto estoura e com `ride_pilot_unstaffed` sem escala. O painel de medição fica em `/admin/corridas/piloto` (`ride_pilot_report`).

**Regra de parada.** Risco de exceder o caixa suspende as inclusões ([portões](08-metricas-e-portoes.md#rede-direta)). Finanças marca a pausa (`frozen`). A pausa preserva quem já está em trânsito.

### A8 · Confirmação do financeiro em DD120 e DD124

Só duas decisões estão marcadas "segue a confirmação do financeiro" em [DECISOES.md](../DECISOES.md). As duas estão implementadas só em ensaio e não fazem parte dos 25 critérios do primeiro turno.

| Decisão | Pergunta ao financeiro, como está no registro |
|---|---|
| DD120 · Bloco por hora e retorno vazio na base da comissão (PAR-606) | Comissão sobre o custo de retorno, que remunera deslocamento sem passageiro |
| DD124 · Voucher reservado nunca vira cobrança pessoal (PAR-506) | Prazo máximo de espera antes de devolver o voucher, aviso ativo à empresa e a quem viaja, e se a nova janela de 30 dias na aplicação tardia é aceitável para o contrato |

1. Financeiro responde cada pergunta por escrito.
2. Produto registra a resposta na linha da DD, com data.
3. Se a resposta mudar a regra, Produto abre uma decisão nova antes de qualquer código.

**Evidência a arquivar.** Resposta do financeiro, com data e responsável. Vale até a revisão da DD.

**O que conferir no produto.** DD124: em `/admin/corridas/contas`, a fila **Vouchers retidos**. DD120: cotação de bloco e de corredor entre municípios, cadastrados em `/admin/corridas/modalidades`.

**Resultados do ensaio.** Na DD120, a cotação fictícia de R$ 144,15 separa R$ 92,15 pelo trajeto e R$ 52,00 pelo retorno. A comissão é R$ 14,41 e o motorista recebe R$ 129,74. A agenda inclui 55 minutos de retorno. Na DD124, Operações devolve um voucher integral vencido ao programa. Em outro trecho, a aplicação tardia do voucher parcial reabre 30 dias, preserva o valor reservado e mantém a escolha do meio de pagamento com a pessoa, que paga R$ 5,00 de diferença no cartão no ensaio. [DD120, pgTAP](../../supabase/tests/database/206d_ride_hourly_intercity.test.sql) · [DD124, pgTAP](../../supabase/tests/database/207a_ride_voucher_release_hold.test.sql)

**Manifestação pendente.** Na DD120, indicar se os R$ 52,00 de retorno do exemplo comporiam a base no contrato aplicável. Na DD124, informar o prazo máximo de retenção, quando e por qual canal avisar empresa e viajante, e se o contrato admite os 30 dias do ensaio. Registrar recorte, referência do contrato, data e responsável para cada resposta.

**Regra de parada.** Sem a confirmação, PAR-506 e PAR-606 ficam sem prova externa no placar. O primeiro turno não depende delas.

### A9 · Primeira corrida real

1. A1 a A7 estão encerrados com evidência arquivada.
2. Jurídico, Operações, Finanças e o representante legal assinam o ato de liberação do turno. O ato publica a combinação de corredor, modalidade, horário, canal e método de pagamento ([O17](17-paridade-funcional-de-mobilidade.md#piloto-em-são-paulo-e-abertura-de-outra-praça)).
3. Os 25 critérios locais de cada jornada estão aceitos em homologação, com o denominador congelado ([seção 5](#5-registro-no-placar-o17)).
4. A corrida segue o [runbook da seção 4](#4-runbook-da-primeira-corrida-real).

**Evidência a arquivar.** Ato de liberação assinado, com período. Relatório da corrida com conciliação em centavos e recibo. O ato vale só para a janela que publica.

**O que conferir no produto.** No backend: `private.ride_deployment` em `live`. Em `/admin/corridas/liberacao`, painel **Chaves da rede**: em `private.ride_network` para `live`, as chaves `module_enabled`, `quote_enabled`, `dispatch_enabled` e `monetization_enabled`, nessa ordem. Cada chave tem dono e só liga com o ato assinado, por proposta que leva a referência do ato e aprovada por outro administrador financeiro ativo. A cotação só é proposta com a área real, o carro econômico autorizado e a apólice real em vigor nos dois sentidos. O ato vale só até a validade gravada: depois dela, as chaves contam como desligadas. Com a rede liberada pelo console, cada viagem precisa do carro econômico autorizado na praça durante a viagem e, para o despacho, da apólice real em vigor no sentido da viagem; desligar o carro ou encerrar a apólice para novas viagens. Desligar as chaves, só parte delas ou encurtar o ato vale na hora.

**Regra de parada.** Ver a [regra de interrupção](#regra-de-interrupção).

## 3. Roteiro do ensaio em aparelhos físicos

O roteiro segue o primeiro marco da tabela de abertura de O17 (exercitar a jornada com passageiro, motorista e plantonista) e o marco de homologação do núcleo das etapas 1 a 4. [O17](17-paridade-funcional-de-mobilidade.md#piloto-em-são-paulo-e-abertura-de-outra-praça) · [Ensaio do motorista](17-ensaio-motorista.md#extrato-e-ensaio-de-campo)

### Preparação do projeto e dos aparelhos

1. **Infraestrutura** identifica a referência do projeto Supabase reservado a QA e a compara com a do site publicado em [O14](14-entrega-multiplataforma.md). Usar projeto com dados sintéticos, cadastro público fechado e apenas contas controladas pela equipe. Confirmar que o cadastro é recusado para um endereço controlado por QA que esteja fora da lista. Aplicar as migrações do SHA candidato. Em projeto novo, fechar as chaves da rede e selecionar `live` com `private.prepare_ride_live_deployment()` antes de cadastrar motoristas e rotas. Se a função indicar rede aberta ou dados de simulação em uso, preparar outro projeto vazio. [Seleção do ambiente](../../supabase/migrations/20261129162534_production_mobility_deployment_guard.sql)
2. **Operações e Engenharia** preparam nesse projeto um corredor e uma janela de QA com contas distintas de passageiro, motorista aprovado e plantonista, dois pontos de encontro de teste e um veículo de teste. Usar o cenário de [corrida em modo live](../../supabase/tests/database/149_ride_live_flow.test.sql) como referência para a rota medida, turno, escala, recibo e elegibilidade. O pgTAP reverte seus dados ao final. A janela do aparelho precisa permanecer disponível entre as sessões. Usar esse conjunto fechado de contas para gerar as ofertas. Manter a integração financeira real desligada. Para a jornada 9 da tabela, usar o [projeto de simulação do Asaas Sandbox](../arquitetura/asaas-sandbox-corridas.md) e um trecho concluído naquele projeto.
3. **Infraestrutura e Mobile** conferem a referência do projeto nas configurações do build e do banco antes de habilitar `location_enabled` e `push_enabled` em `private.ride_signal_settings`. Configurar a Edge Function `ride-alerts`, o endereço `ride_alerts_url` do próprio projeto e o segredo do agendador. Usar o Firebase do build Android e, no iPhone, o destino APNs correspondente ao `aps-environment` do app assinado (sandbox para desenvolvimento, produção da Apple para TestFlight). Configurar o mapa licenciado. Gerar os builds assinados com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` de QA. [Configuração de GPS, mapas e push](../ARQUITETURA.md#rede-direta-de-motoristas)
   - O ensaio automatizado chama os endpoints de alerta e expurgo com credencial ausente, incorreta e válida. Começa com push desligado e o bucket de dossiês vazio, no runtime local em simulação. Depois cria dois dossiês fictícios vencidos com imagens. O `HEAD` autenticado preserva os arquivos e registros. O primeiro `POST` remove o arquivo e os registros sem retenção, e preserva os bytes e registros do outro até vencer a retenção específica. Uma nova chamada remove o segundo dossiê e a última encontra zero arquivos na fila. O recebimento de push, a instalação assinada e a comprovação de expurgo no ambiente de homologação continuam com os aceites de A5. [Ensaio de ponta a ponta](../../scripts/e2e-functions.mjs) · [Provisionamento](../arquitetura/infra.md#vault-do-postgres-agendador)
4. **QA** abre o turno na área do motorista, fica online e ativa **alertas de ofertas**. Com a tela bloqueada, o passageiro pede a corrida de teste. Conferir no aparelho a notificação para abrir o WorkEasy, sem endereço, preço ou nome do passageiro. Abrir a oferta e aceitar. A entrega pelo provedor e o recebimento visível no aparelho são duas observações distintas. Repetir com o motorista em cada plataforma.
5. **QA e Privacidade** iniciam a aproximação e ativam **localização deste trecho** com consentimento de quem porta o aparelho. Em `accepted`, `ride_can_transmit` deve devolver `false`. Em `arriving` e `boarded`, o motorista atribuído pode transmitir. No percurso controlado, mover o aparelho mais de 25 m com a tela bloqueada e conferir no servidor se aumentou o número de posições do trecho. Após o PIN e o embarque, comparar `ride_progress` nas sessões do passageiro e do plantonista. O passageiro vê a posição recente e o plantonista recebe o progresso sem esse ponto. Interromper a rede por mais de dois minutos e conferir que a posição antiga deixa de aparecer ao atualizar. Ao reconectar, conferir o horário de uma nova amostra recebida. [Regras de telemetria e expurgo](../../supabase/migrations/20261127000401_ride_telemetry.sql)
6. **Encerramento.** Verificar o fim da coleta na conclusão e, em corridas de teste separadas, ao sair ou trocar de conta. Registrar o último horário confirmado e verificar que ele não avança mesmo com novo deslocamento. Desabilitar os alertas, encerrar o turno e desligar os sinais e o despacho da janela de QA. Privacidade verifica que o expurgo agendado removeu as posições após 24 horas e o próximo ciclo de cinco minutos. Registrar no O14 o projeto de homologação, SHA do app e do backend, modelo, SO, jornada, horários, resultado e responsável. Contagens e horários bastam para verificar armazenamento e expurgo. Omitir tokens, coordenadas e códigos de embarque das evidências compartilhadas.

Para a prova de tela bloqueada, encerramento e expurgo, executar esta leitura no banco de QA com a conta de operação autorizada. Em `psql`, definir `trecho_qa` com o UUID do trecho pelo comando `\set trecho_qa UUID`. Comparar as contagens e o último horário antes e depois de cada ação.

```sql
select count(*) as amostras, max(observed_at) as ultima_amostra
from private.ride_observations
where leg_id = :'trecho_qa'::uuid;
```

**Sessões para as jornadas.**

- Três sessões independentes, cada uma em um aparelho: passageiro, motorista e plantonista. O plantonista pode usar o navegador em `/admin/corridas`.
- Pelo menos um Android e um iPhone físicos. Repetir cada jornada com o motorista em cada sistema.
- Identidades, veículos, contatos e prestadores fictícios. Discador com destino de teste nos ensaios de emergência ([plantão](../RUNBOOKS.md#plantão-humano-e-protocolos-da-rede-direta)).
- Anotar antes de começar: modelo, SO, revisão do app, SHA do backend e horário.

Cada passo tem o próprio resultado esperado. Anotar "ok" ou a falha observada em cada linha.

| Jornada | Passo | Ação | Resultado esperado |
|---|---|---|---|
| 1 · Corrida normal | 1.1 | Passageiro cota e aceita a corrida | Preço aceito fica registrado no pedido |
| 1 · Corrida normal | 1.2 | Motorista recebe a oferta com a tela bloqueada | A oferta chega ao aparelho bloqueado |
| 1 · Corrida normal | 1.3 | Motorista aceita | Uma única atribuição. Passageiro vê a etapa correta |
| 1 · Corrida normal | 1.4 | Motorista marca chegada e confirma o PIN | Passageiro vê a etapa de embarque |
| 1 · Corrida normal | 1.5 | Motorista conclui | Preço concluído igual ao aceito. A coleta de posição termina na conclusão |
| 2 · Reserva sem condutor | 2.1 | Passageiro agenda a reserva | Reserva registrada com o prazo |
| 2 · Reserva sem condutor | 2.2 | Nenhum motorista aceita até o prazo | Passageiro recebe a decisão no canal escolhido e vê reagendamento ou cancelamento. Plantão disponível |
| 3 · Recusa e reoferta | 3.1 | Motorista A recusa | A recusa fica na trilha do pedido |
| 3 · Recusa e reoferta | 3.2 | Motorista B aceita | B é o único confirmado |
| 3 · Recusa e reoferta | 3.3 | Repetir com dois aceites simultâneos | Um único motorista confirmado. Desfecho explícito na trilha do pedido |
| 4 · Destino alterado | 4.1 | Durante a viagem, passageiro propõe nova parada | Nada muda antes do aceite |
| 4 · Destino alterado | 4.2 | Pagador e motorista aceitam | Nova versão de rota e preço |
| 4 · Destino alterado | 4.3 | Repetir com recusa | Vale a versão anterior |
| 5 · Ausência no embarque | 5.1 | Motorista marca chegada | Chegada registrada |
| 5 · Ausência no embarque | 5.2 | Passageiro não aparece | Plantão confere a ocorrência antes de qualquer custo. Custo devido registrado, inclusive zero com evidência |
| 6 · Perda de sinal | 6.1 | Desligar os dados do motorista no trajeto | Posição antiga indicada como desatualizada |
| 6 · Perda de sinal | 6.2 | Religar os dados | O painel relê a etapa no servidor. Nenhuma ação duplicada |
| 7 · Permissão de posição negada | 7.1 | Motorista nega a localização | O app informa a falta de permissão. Nenhuma posição é enviada |
| 8 · Ocorrência de segurança | 8.1 | Passageiro aciona ajuda | Protocolo aberto mesmo sem equipe online. Discador de teste abre |
| 8 · Ocorrência de segurança | 8.2 | Plantonista assume e encerra | Encerramento não altera a viagem nem o livro |
| 9 · Falha de pagamento | 9.1 | No ensaio do PSP, provocar recusa na emissão | Nenhuma cobrança duplicada. Anotar a resposta exibida |
| 9 · Falha de pagamento | 9.2 | Provocar timeout na emissão | A cobrança fica em estado desconhecido |
| 9 · Falha de pagamento | 9.3 | Usar **Consultar situação no Asaas** | A situação se resolve sem segunda cobrança |
| 10 · Retorno de prestador | 10.1 | Abrir atendimento vinculado com ida e volta | Serviço e trechos em livros separados |
| 10 · Retorno de prestador | 10.2 | O serviço termina mais cedo | A volta preserva a cotação ou abre nova com aceite |
| 11 · Troca de conta e sessão encerrada | 11.1 | Motorista sai da conta no meio do turno | O envio de posição para. Ofertas param |
| 11 · Troca de conta e sessão encerrada | 11.2 | Conferir o trecho assumido | O trecho segue para o plantão |
| 12 · Acessibilidade | 12.1 | Repetir a jornada 1 com TalkBack | Preço, PIN e emergência acessíveis (PAR-305) |
| 12 · Acessibilidade | 12.2 | Repetir a jornada 1 com VoiceOver | Preço, PIN e emergência acessíveis (PAR-305) |
| 12 · Acessibilidade | 12.3 | Repetir com texto a 200% | Preço, PIN e emergência legíveis e acessíveis (PAR-305) |

**Onde registrar.**

- Em [O14](14-entrega-multiplataforma.md): aparelho, SO, revisão do app e horário de cada jornada, como pede [nativo.md](../arquitetura/nativo.md#rede-de-motoristas-d14-27112026).
- No placar O17, resultado de aceite técnico: SHA, teste, plataforma e resultado observado por PAR ([seção 5](#5-registro-no-placar-o17)).
- Em cada jornada, conferir atores, horários, preço combinado, estados finais e saldos.

## 4. Runbook da primeira corrida real

O [runbook da rede direta](../RUNBOOKS.md#rede-direta-de-motoristas) já cobre a abertura e o fechamento do turno, os sinais de exceção e o plantão. Esta seção só ordena os passos da primeira corrida e aponta para ele.

### Uma hora antes: decidir seguir ou não

Seguir só se todos os itens estiverem conferidos. Um item em falta é "não seguir".

1. O ato de liberação do turno está assinado e cobre esta janela (A9).
2. `private.ride_pilot` cobre a janela, não está em pausa e tem teto livre para a corrida (A7).
3. `private.ride_coverage` e `private.ride_support_channels` cobrem a janela até o último retorno (A6).
4. Titular e suplente fizeram a [abertura do turno](../RUNBOOKS.md#rede-direta-de-motoristas): escalas, motorista e veículo, limites, pontos de encontro, canal, filas e conexão.
5. O telefone do plantão e o contato alternativo estão visíveis aos participantes.
6. O motorista tem revisão aprovada dentro da validade, termo assinado e apólice vigente (A1, A2, A3).
7. `private.ride_area_authorizations` das duas áreas tem `until_at` futuro.
8. A liberação financeira, o sentido do corredor no PSP, a carteira do motorista e a liberação `pix` estão dentro da validade (A4).
9. O protocolo do piloto está congelado: hipótese, grupo comparável e piso por hora ([portões](08-metricas-e-portoes.md#rede-direta)).

### Durante a corrida

1. Em `/admin/corridas/piloto`, incluir a referência da solicitação antes de mostrar o preço (`ride_enroll`).
2. O passageiro cota e aceita. Conferir no aceite a tarifa, os adicionais, o pagador e a validade.
3. O motorista aceita a oferta. Conferir uma única atribuição.
4. Acompanhar aproximação, chegada, PIN no embarque e conclusão. Para exceções, seguir a [tabela de sinais](../RUNBOOKS.md#rede-direta-de-motoristas).
5. Após a conclusão, o pagador seleciona **Emitir fatura Pix**. O plantão acompanha em **Ocorrências da cobrança**.
6. Em timeout, usar **Consultar situação no Asaas** antes de qualquer nova tentativa ([conciliação](../arquitetura/asaas-producao-corridas.md#conciliação-e-recuperação)).

### Depois da corrida: conciliar

1. Aguardar o estado `RECEIVED` do PSP. `CONFIRMED` ainda está em liquidação e não entra no livro.
2. Conferir em centavos, pelo D14: comissão = 10% da tarifa-base do trecho, com a fração truncada uma vez. Adicionais autorizados, como pedágio, vão ao motorista fora da base. Repasse do motorista = tarifa-base − comissão + adicionais.
3. Exemplo fictício do ensaio O16: tarifa de 1.872 centavos, comissão de 187 centavos e repasse de 1.685 centavos.
4. Confrontar o valor cobrado, a tarifa do PSP, o líquido, o split realizado e a carteira de destino com o extrato do PSP. A tarifa do Asaas sai do líquido. O servidor recusa emitir se o líquido não cobrir o repasse. O valor da tarifa deve ser confirmado no contrato (Financeiro).
5. Conferir o recibo: tarifa, adicionais, valor final e pagamento confirmado. O passageiro vê só o próprio documento. O pagador distinto vê demonstrativo sem mapa nem placa ([recibo](../juridico/13-rede-direta-de-motoristas.md#evidência-técnica-do-recibo)).
6. Em `/admin/corridas/piloto`, registrar o desfecho com contribuição em reais e minutos da equipe (`ride_close_observation`). O registro guarda quem encerrou.
7. Fazer o fechamento do turno do [runbook](../RUNBOOKS.md#rede-direta-de-motoristas): pedidos, trechos, consentimentos, extras, recibos, repasses e ocorrências.
8. Financeiro aprova e registra qualquer ajuste. Diferença de cobrança segue a [tabela de sinais](../RUNBOOKS.md#rede-direta-de-motoristas).

### Regra de interrupção

Interromper novas corridas quando houver qualquer um destes sinais ([portões](08-metricas-e-portoes.md#rede-direta)):

- falta de cobertura do plantão ou do retorno;
- incidente crítico de segurança, privacidade ou dinheiro;
- risco de exceder o teto ou o caixa;
- cobrança ambígua, duplicada ou com recebedor divergente;
- apólice, habilitação, autorização de área ou liberação do PSP vencida.

Como interromper: Finanças marca a pausa do piloto, e Financeiro desliga a liberação financeira ou o sentido do corredor em `/admin/corridas/liberacao`. Desligar vale na hora, por um administrador, com motivo; não espera segunda aprovação. A pausa preserva o atendimento de quem já está em trânsito. A recepção de eventos do PSP continua para conciliar valores devidos. Em incidente de localização ou segurança, seguir a linha correspondente do [runbook](../RUNBOOKS.md#rede-direta-de-motoristas). Retomar só depois de registrar alcance, responsável e conferência da correção.

## 5. Registro no placar O17

O17 define três resultados lado a lado ([placar](17-paridade-funcional-de-mobilidade.md#placar-e-evidência-por-praça)). O registro é feito na tela `/admin/corridas/placar`, que entra com o PR #68 (migração `20261128100601`, decisão DD126). Cada função exige o admin financeiro, usa uma chave de idempotência e grava auditoria. O placar começa em 0/47.

| Função | Uso |
|---|---|
| `public.admin_o17_scoreboard()` | Ler os três resultados e o denominador |
| `public.admin_o17_prepare_first_window(...)` | Preparar em uma transação os critérios faltantes do carro econômico em São Paulo para a jornada e a plataforma escolhidas |
| `public.admin_o17_save_criterion(...)` | Incluir ou alterar um critério local antes do congelamento |
| `public.admin_o17_remove_criterion(...)` | Remover um critério antes do congelamento |
| `public.admin_o17_freeze_criteria(...)` | Congelar os critérios de uma jornada (país, cidade, mercado) antes do ensaio |
| `public.admin_o17_exclude_criterion(...)` | Excluir um critério por inaplicabilidade, com motivo |
| `public.admin_o17_record_acceptance(...)` | Registrar aceite técnico |
| `public.admin_o17_record_proof(...)` | Registrar prova externa |
| `public.admin_o17_record_availability(...)` | Registrar disponibilidade comercial |

**Ordem.**

1. Em **Denominador local → Preparar primeira janela de São Paulo**, escolher a jornada e a plataforma do protocolo. Conferir os 25 critérios, preparar o rascunho e repetir para a outra jornada. Se houver divergência, o painel identifica os registros que exigem revisão. Em **Congelar denominador**, conferir 25 critérios por jornada e registrar a referência do ato com corredor, janela e Pix. O congelamento abrange toda a jornada daquela cidade. Dependência bloqueada fica no denominador. [Ensaio das duas jornadas](../../supabase/tests/database/209b_o18_primeiro_turno.test.sql)
2. Excluir só o que for inaplicável, sempre com motivo.
3. Registrar cada resultado com o documento já arquivado no ato correspondente.

| Resultado | Campos a registrar, como O17 define | Origem neste pacote |
|---|---|---|
| Aceite técnico | Por PAR: SHA, teste, plataforma e resultado observado | Testes do repositório e [ensaio em aparelhos](#3-roteiro-do-ensaio-em-aparelhos-físicos) (A5) |
| Prova externa | Por país, cidade, mercado (avulsa ou transporte de prestador), plataforma e modalidade: IDs com a prova da última coluna da matriz, ambiente, responsável, documento e data | A1 a A6 e A8 |
| Disponibilidade comercial | No mesmo recorte: intervalo autorizado e horário de suporte. Em campo separado, a data da primeira viagem real | A9 e escala de A6 |

**Regras de crédito.**

- O placar global só credita o PAR quando todo o incremento da linha está demonstrado. Uma subcapacidade aceita no piloto vale só na célula local.
- Uma prova de praça ou plataforma vale só para o recorte comprovado. A prova no Android não credita o iOS.
- As provas que dependem da primeira viagem ou da liquidação real (por exemplo, o primeiro ciclo de PAR-408 e a primeira transação de PAR-402) entram depois da abertura e condicionam a ampliação.
- A data da primeira viagem real só é registrada depois da conciliação da seção 4.
- O servidor só credita um PAR com pelo menos um aceite técnico, com todas as subcapacidades exigidas da linha (no PAR-603, táxi e moto) e com prova ao vivo em cada critério não excluído.
- Uma prova com data anterior ao congelamento da jornada é recusada. Uma prova ao vivo só é aceita no ambiente real e não pode usar referência fictícia ou de ensaio.
- A disponibilidade comercial só é aceita para um critério que já tem prova ao vivo.
