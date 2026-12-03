# F09: Crédito e antecipação de recebíveis via PSP para prestadores

Dossiê de pesquisa. Não é parecer jurídico, contábil, tributário nem de propriedade intelectual; serve de base para a conversa com o profissional competente.

Rascunho para revisão de advogado. Não é parecer jurídico.

A pesquisa inicial de 08/11/2026 e a atualização documental de 03/12/2026 cobrem a hipótese de antecipação de recebíveis ou crédito a prestadores pelo parceiro de pagamentos na fase 4. O enquadramento do fluxo depende de parecer antes de qualquer oferta.

## Resumo

- O Banco Central identifica a instituição de pagamento Asaas e confirma a mudança da antiga SCD para SCFI. O aditivo público descreve possíveis cessionários, entre eles o FIDC Asaas e a SCFI. O contrato aplicável precisa identificar a instituição, o titular do recebível e as obrigações de cada parte. [Instituições e cessão](#quem-financia)
- A Resolução CMN 5.050/2022 segue vigente para SCD e SEP. A Resolução CMN 4.935/2021, art. 12, V, prevê o encaminhamento de propostas de crédito por correspondente contratado. A hipótese de divulgação de um link e o arranjo com coleta de propostas ainda dependem de análise do fluxo concreto. [Normas](#22-quadro-das-normas)
- A documentação do Asaas descreve cartão, boleto e Pix conforme elegibilidade. Em cobrança antecipada, o split é validado ou calculado sobre o líquido após taxas. [Simulação de conciliação](#conciliação-do-split-em-simulação)
- O CDC exige, na oferta de crédito, informações como a taxa efetiva anual, o custo efetivo total (CET) e a soma total a pagar (arts. 52 e 54-B). Se o prestador é "consumidor" quando toma crédito para a própria atividade é questão aberta. A LGPD exige base legal e transparência para usar dados do app numa análise de crédito (arts. 7, 9 e 20).
- A hipótese continua em pesquisa. A decisão depende de parecer sobre o papel da plataforma, condições contratuais para a conta e pelo menos um ciclo de pagamentos reais medido por prestador.

## Método e limites da pesquisa inicial

- Como foi lido: buscas (WebSearch) e leituras (WebFetch) em 2026-11-08. O WebFetch devolve texto extraído por ferramenta, não cópia integral. As aspas deste dossiê vêm desse texto extraído e precisam ser conferidas no original antes de qualquer uso jurídico. Cada fonte aberta está listada em "Fontes consultadas", com a data de abertura.
- Abertas com conteúdo utilizável: página do produto do Asaas; três posts do blog do Asaas; CDC consolidado (Câmara); LGPD consolidada (Câmara, HTML); Lei 4.595/1964 (publicação original, Câmara); Resolução CMN 5.050/2022 (cópia de terceiro, não o DOU); resumo jurídico da Felsberg sobre a Resolução CMN 4.935/2021 (secundária); página de dados da Lei 12.414/2011 (Câmara, sem o texto dos artigos).
- Não abertas ou falhas: Resolução CMN 5.177/2024 (página do BCB sem conteúdo); Resolução CMN 4.656/2018 (PDF do BCB ilegível); texto primário da Resolução CMN 4.935/2021 (PDF do BCB ilegível, caminho alternativo com erro 404, cópia do Poder360 bloqueada, resumo do Mattos Filho com erro 403); planalto.gov.br (CDC, LGPD e Lei 4.595 bloqueados por "Acesso Negado" em todas as tentativas); DOU (in.gov.br) com erro 502; LGPD em PDF da Câmara ilegível. Para CDC e LGPD usei as versões consolidadas HTML da Câmara, que abriram.
- Não pesquisado: jurisprudência do STJ sobre consumidor (destinatário final); termos do contrato Asaas sobre indicação, afiliação ou uso de marca; registro de FIDC na CVM; registro de SCD ou SCFI no BCB; Lei 13.506/2017 e as normas de instituição de pagamento. O arquivo DECISOES.md (linha 63) cita a Lei 12.865/2013 e a "Res. BCB 150/2021" como pontos de parecer pendentes; não as verifiquei aqui.
- Busca local no repositório: buscas por crédito, antecipação, correspondente, fintech e recebível em DECISOES.md e ARQUITETURA.md (saída limitada a 30 linhas) não trouxeram menções ao tema. As menções ao Asaas tratam de cobrança, webhook e split.
- Não há dado de uso real: segundo o contexto do projeto (PREAMBLE.md, seção 1), nada foi testado contra o Asaas real, e a comissão e a retenção (escrow) estão desligadas até parecer jurídico.

## 1. Produto de antecipação do Asaas (a)

Fonte principal: página oficial https://asaas.com/antecipacao-de-recebiveis, aberta em 2026-11-08 por extração. A página não mostra data de atualização; o rodapé traz "© Copyright 2026".

**Recebíveis elegíveis**

- Cartão de crédito: cobranças à vista ou parceladas (todas as parcelas ou só uma), assinaturas recorrentes e vendas pelo Asaas Tap.
- Boleto bancário: cobrança à vista, uma parcela ou cobranças recorrentes.
- A Central de Ajuda do Asaas inclui Pix, boleto e cartão entre os meios com antecipação, conforme a elegibilidade da cobrança e da conta. [Central de Ajuda do Asaas](https://central.ajuda.asaas.com/hc/pt-br/articles/32084513868059-Como-funciona-a-antecipa%C3%A7%C3%A3o-de-receb%C3%ADveis-no-Asaas)

**Quem pode**

- MEI e pessoa física podem contratar, "é necessário cumprir alguns requisitos", que a página não detalha.
- Excluídos: empresas ligadas a doação, sorteio ou rifa.

**Requisitos extraídos da página**

- Cartão: vencimento não inferior a 8 dias úteis; cadastro aprovado no Asaas; selfie aprovada ou primeira transferência (Pix ou TED) concluída pela plataforma.
- Boleto avulso: a ajuda do Asaas informa vencimento mínimo de oito dias úteis e máximo de 90 dias. Exige cadastro aprovado, limite disponível e documento fiscal ou contrato assinado conforme o caso. Para serviço, exige que a execução tenha começado.
- Para boleto, a pessoa jurídica precisa de 45 dias desde a aprovação da selfie ou a primeira transferência. Para pessoa física, são 180 dias desde a aprovação da selfie ou 90 dias desde a primeira transferência. [Requisitos do Asaas para boleto](https://central.ajuda.asaas.com/hc/pt-br/articles/32087290335131-Quais-s%C3%A3o-os-requisitos-para-antecipar-cobran%C3%A7as-de-boleto)
- Análise: "Antecipação sujeita a análise de crédito." Um post do blog do Asaas, visto só em resultado de busca, diz que há consulta a bureaus de crédito. Não aberto [incerto].

**Taxas e prazos publicados na página consultada em 08/11/2026**

| Item | Valor informado na página |
|---|---|
| Cartão, cobranças online | "A partir de 1,25% ao mês" |
| Boleto | "A partir de 5,79% ao mês". No simulador de boleto à vista: "Já incluso taxa de R$ 1,08", seguido de "+ taxa de antecipação de 5,79% ao mês" |
| Antecipação automática | "as taxas são de 1,15%" (período não informado) |
| Asaas Tap, à vista | "taxa zero de antecipação para crédito à vista" |
| Asaas Tap, parcelado | "a partir de 1,25% ao mês" |
| Imposto | "O Asaas não cobra taxa de IOF." Afirmação do Asaas; o tratamento tributário não foi verificado |
| Prazo de recebimento | "Receba em até 2 dias úteis para cartão e 3 dias úteis para boleto", sujeito a análise |

Exemplo da própria página (texto alternativo de uma imagem): cobrança de R$ 990,00 com vencimento em 32 dias, com opção de antecipar em 2 dias úteis e receber R$ 932,43. Cálculo nosso: a diferença de R$ 57,57 equivale a 5,8% do valor. É o custo total do exemplo, não uma taxa anualizada.

### Quem financia

- O BCB identifica a Asaas Gestão Financeira Instituição de Pagamento S.A., CNPJ-base 19.540.550. Em ato distinto, o processo 294821 aprovou em 24/12/2025 a mudança de objeto da Asaas Sociedade de Crédito Direto S.A., CNPJ-base 48.786.608, para Asaas Sociedade de Crédito, Financiamento e Investimento S.A. O ato foi publicado no DOU de 30/12/2025. [Comunicado BCB 41.141](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=41141&tipo=Comunicado) · [Quadro de autorizações do BCB](https://www.bcb.gov.br/content/estabilidadefinanceira/evolucaosfnmes/202512%20-%20Quadro%2004%20-%20Autoriza%C3%A7%C3%B5es%20e%20altera%C3%A7%C3%B5es%20societ%C3%A1rias%20-%20principais%20ocorr%C3%AAncias.pdf#page=1)
- O aditivo público identifica a instituição de pagamento como parte que operacionaliza a cessão e prevê possíveis cessionários, entre eles o FIDC Asaas e a SCFI. A CVM identifica o FIDC Asaas Responsabilidade Limitada pelo CNPJ 29.828.802/0001-76. O documento da operação precisa identificar o cessionário efetivo e as regras aplicáveis ao título. [Aditivo público do Asaas](https://central.ajuda.asaas.com/hc/pt-br/articles/32098812661275-Termo-Aditivo-Antecipa%C3%A7%C3%A3o-de-Receb%C3%ADveis) · [Consulta CVM](https://cvmweb.cvm.gov.br/swb/sistemas/scw/cpublica/Balancete/CPublicaBalancete.asp?PK_PARTIC=174037&TpConsulta=22&TpPartic=87)

### Conciliação do split em simulação

O Asaas indica que o split percentual incide sobre o líquido final depois das taxas da cobrança e da antecipação. A soma dos valores fixos precisa caber nesse líquido. O provedor pode bloquear valores por divergência. A documentação distingue o evento de antecipação e o de liquidação de cada split. [Split em cobranças antecipadas](https://docs.asaas.com/docs/split-em-cobrancas-antecipadas)

| Cenário | Bruto | Taxa da cobrança | Custo da antecipação | Líquido final | Resultado esperado |
|---|---:|---:|---:|---:|---|
| Split fixo dentro do líquido | R$ 100,00 | R$ 3,00 | R$ 7,00 | R$ 90,00 | Repasse de R$ 85,00 e saldo de R$ 5,00 |
| Split fixo acima do líquido | R$ 100,00 | R$ 3,00 | R$ 7,00 | R$ 90,00 | Split de R$ 95,00 excede o líquido em R$ 5,00 |
| Split de 40% | R$ 100,00 | R$ 3,00 | R$ 7,00 | R$ 90,00 | Repasse de R$ 36,00 e saldo de R$ 54,00 |

Valores fictícios calculados em centavos. Para homologar uma operação, o Financeiro deve conferir a titularidade da conta e do recebível, a base dos repasses, quem arca com o custo, a elegibilidade por meio de pagamento e os extratos de estorno, contestação e eventual recompra. A conciliação deve identificar cada cobrança e cada beneficiário e conferir a liquidação do split com o extrato do parceiro. [Aditivo público do Asaas](https://central.ajuda.asaas.com/hc/pt-br/articles/32098812661275-Termo-Aditivo-Antecipa%C3%A7%C3%A3o-de-Receb%C3%ADveis)

## 2. Regulação aplicável (b)

### 2.1 Normas vigentes consultadas em 03/12/2026

O Banco Central confirma a revogação integral da Resolução CMN 4.656/2018 a partir de 01/01/2025. A Resolução CMN 5.177/2024 cuida da remuneração de administradores e concluiu essa revogação. A Resolução CMN 5.050/2022 segue publicada como vigente, com alterações da 5.159/2024 e da Resolução Conjunta 14/2025. A SCFI tem regulação própria na Resolução CMN 5.237/2025. [CMN 4.656](https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50579/Res_4656_v8_L.pdf) · [CMN 5.177](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5177&tipo=Resolu%C3%A7%C3%A3o+CMN) · [CMN 5.050](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5050&tipo=Resolu%C3%A7%C3%A3o+CMN) · [CMN 5.159](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5159&tipo=Resolu%C3%A7%C3%A3o+CMN) · [CMN 5.237](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5237&tipo=Resolu%C3%A7%C3%A3o+CMN)

### 2.2 Quadro das normas

| Norma | Ponto do fluxo para conferir |
|---|---|
| Lei 4.595/1964, arts. 17 e 18 | A definição de instituição financeira e a autorização prévia para funcionamento orientam a análise do papel de cada parte. [Lei 4.595](https://www.planalto.gov.br/ccivil_03/leis/l4595.htm) |
| Resolução CMN 5.050/2022, arts. 7º, 8º, 15 e 22 | Regula SCD e SEP. A SCD opera por plataforma eletrônica e o texto delimita as fontes dos recursos e formas de financiamento. A SEP tem regras próprias para empréstimo ou financiamento entre pessoas. [CMN 5.050](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5050&tipo=Resolu%C3%A7%C3%A3o+CMN) |
| Resolução CMN 5.237/2025, art. 3º | O funcionamento da SCFI depende de autorização do BCB. [CMN 5.237](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5237&tipo=Resolu%C3%A7%C3%A3o+CMN) |
| Resolução CMN 4.935/2021, arts. 3º, 12, V, 15 e 16 | O correspondente atua por conta e sob as diretrizes da instituição contratante. O contrato pode incluir recepção e encaminhamento de propostas de crédito concedido pela instituição. A norma disciplina as cláusulas do contrato de correspondente para operações de crédito e a qualidade técnica do atendimento. [CMN 4.935](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=4935&tipo=Resolu%C3%A7%C3%A3o+CMN) |
| Lei 12.414/2011, arts. 4º e 7º | O cadastro positivo tem finalidades específicas. A disponibilização do histórico de crédito ao consulente exige autorização prévia e específica do cadastrado. [Lei 12.414](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2011/lei/l12414.htm) |
| CDC, arts. 2º, 7º, 25, 34, 52 e 54-B | Identificar a relação e as informações aplicáveis à oferta ou ao contrato. Ver item 3.2. |
| LGPD, arts. 7º, 9º e 20 | Identificar finalidade, base legal, transparência e revisão de decisões automatizadas. Ver item 4. |

## 3. Encaminhar ou ser parte (c)

### 3.1 O que as fontes abertas permitem concluir

- Pela página, a antecipação é oferecida pelo Asaas, e a WorkEasy não aparece como parte da operação. Isso favorece o encaminhamento, mas não resolve o enquadramento.
- A indicação pode cair em três categorias, e nenhuma fonte aberta diz qual é a correta:
  1. Mera informação ou link para o site de terceiro, sem remuneração. A única hipótese que as fontes não contrariam.
  2. Indicação remunerada (comissão por contrato fechado). Aqui cabe a dúvida sobre intermediação de recursos (Lei 4.595, art. 17) e sobre remuneração de correspondente.
  3. Atuação contratada como correspondente. O art. 12, V, da Resolução CMN 4.935/2021 abrange propostas de crédito. O Jurídico precisa verificar se o produto e o fluxo propostos se enquadram e qual instituição poderia contratar. [CMN 4.935](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=4935&tipo=Resolu%C3%A7%C3%A3o+CMN)
- Os textos do SCD e do SEP (Res. CMN 5.050) tratam a plataforma como canal da instituição autorizada. Não há regra aberta sobre indicação de prestador por plataforma terceira. Não tomar essa ausência como permissão.
- A Lei 4.595 (art. 17) define como instituição financeira quem exerce "coleta, intermediação ou aplicação de recursos financeiros", e o art. 18 exige autorização prévia do BCB para funcionar. Se a indicação envolver receber, reter ou repassar recursos do crédito, a análise muda. Esse é o ponto mais sensível, e a fonte aberta não resolve.

### 3.2 CDC: o que a oferta de crédito precisa informar

Fonte: Código de Defesa do Consumidor, versão consolidada da Câmara dos Deputados (https://www2.camara.leg.br/legin/fed/lei/1990/lei-8078-11-setembro-1990-365086-normaatualizada-pl.html), aberta em 2026-11-08.

- Art. 52, caput: quem outorga crédito ou concede financiamento ao consumidor deve informá-lo "prévia e adequadamente" sobre, entre outros, o preço em moeda nacional (I), "montante dos juros de mora e da taxa efetiva anual de juros" (II), os "acréscimos legalmente previstos" (III), o "número e periodicidade das prestações" (IV) e a "soma total a pagar, com e sem financiamento" (V). O texto aberto não traz inciso VI.
- Art. 54-B, caput: no fornecimento de crédito, "além das informações obrigatórias previstas no art. 52 deste Código e na legislação aplicável à matéria, o fornecedor ou o intermediário deverá informar o consumidor, prévia e adequadamente, no momento da oferta, sobre" os itens do caput, que não foram lidos. O texto cita expressamente o intermediário, o que importa para o papel da WorkEasy (item 3.1). O §1º exige que essas informações constem "de forma clara e resumida" do contrato, da fatura ou de instrumento apartado. O §2º diz que o custo efetivo total "consistirá em taxa percentual anual". O artigo foi inserido pela Lei 14.181/2021, segundo a nota de alteração do texto aberto.
- Consumidor ou não: o art. 2 define consumidor como "toda pessoa física ou jurídica que adquire ou utiliza produto ou serviço como destinatário final". O prestador que toma crédito para a própria atividade pode ou não ser consumidor nessa operação. A jurisprudência não foi pesquisada [incerto].
- Responsabilidade: o art. 7, parágrafo único, o art. 25, §1º, e o art. 34 tratam de responsabilidade solidária. O art. 34 diz que "o fornecedor do produto ou serviço é solidariamente responsável pelos atos de seus prepostos ou representantes autônomos". Se a WorkEasy atuar como representante do fornecedor de crédito, essa regra pode alcançá-la. Isso precisa de parecer.

## 4. Inadimplência e avaliação de crédito com dados (d)

**Quem assume o risco**

- O aditivo do Asaas prevê deveres do cedente e hipóteses de recompra e compensação em saldo. O contrato aplicável deve indicar quais obrigações alcançam a conta do prestador e se há efeito sobre os repasses da plataforma. [Aditivo público do Asaas](https://central.ajuda.asaas.com/hc/pt-br/articles/32098812661275-Termo-Aditivo-Antecipa%C3%A7%C3%A3o-de-Receb%C3%ADveis)
- A WorkEasy passaria a ter risco de crédito se garantisse o recebível, pagasse a antecipação, recomprasse o título ou retivesse valores para cobrir inadimplência. Esses cenários estão fora do escopo permitido pelo plano (comissão e escrow desligados).

**Dados do app em uma análise de crédito**

Os dados do próprio app (atendimentos, valores recebidos, avaliações) são dados pessoais do prestador, pessoa física ou MEI. Fonte: LGPD, versão consolidada da Câmara (https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html), aberta em 2026-11-08.

- Art. 7, caput: o tratamento "somente poderá ser realizado nas seguintes hipóteses". Entre elas: I, "mediante o fornecimento de consentimento pelo titular"; II, "para o cumprimento de obrigação legal ou regulatória pelo controlador"; V, "quando necessário para a execução de contrato ou de procedimentos preliminares"; X, "para a proteção do crédito, inclusive quanto ao disposto na legislação pertinente".
- Art. 9, caput: o titular tem "direito ao acesso facilitado às informações sobre o tratamento de seus dados" (finalidade, forma, duração, controlador, compartilhamento).
- Art. 20, caput: o titular pode "solicitar a revisão de decisões tomadas unicamente com base em tratamento automatizado", incluídas as que definam perfil "de consumo e de crédito". §1º: o controlador deve fornecer, quando solicitado, "informações claras e adequadas a respeito dos critérios" usados, ressalvados segredos comercial e industrial.
- A Lei 12.414/2011 distingue a pontuação do histórico de crédito e limita as finalidades de uso. A condição de consulente depende da relação econômica com o cadastrado. O Jurídico precisa verificar quem pode consultar, para qual finalidade e com qual autorização. [Lei 12.414/2011, arts. 2º, V, 4º, IV, e 7º](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2011/lei/l12414.htm)
- Ponto em aberto: a hipótese do art. 7, X (proteção do crédito) não tem, nas fontes lidas, aplicação confirmada a uma plataforma que não é credora. O consentimento específico (art. 7, I) é a base mais conservadora a considerar. A escolha cabe ao advogado.

## 5. Métricas mínimas (e)

- Nenhuma fonte aberta traz número de viabilidade. Não vou propor um limiar sem base.
- Por meio de pagamento, somar o valor dos recebíveis elegíveis por prestador na janela e medir o número de prestadores aptos, o valor elegível total e a parcela com interesse observado. Nos ensaios autorizados, conferir o custo e o líquido da antecipação, divergências, cancelamentos, estornos e recompras.
- Hoje esse dado não existe: os pagamentos não foram testados contra o Asaas real e não há usuários reais (PREAMBLE.md, seção 1).
- Se algum dia houver remuneração por indicação, a conta muda: entram a receita de comissão, o risco regulatório e o custo de conformidade. Nada disso foi modelado.
- Gatilho proposto, sem número: só voltar ao tema depois de pagamentos reais em produção, medição de volume por prestador e parecer de advogado.

## 6. Pré-requisitos

| Pré-requisito | Motivo | Situação |
|---|---|---|
| Parecer de advogado sobre o papel da WorkEasy (informação, indicação remunerada ou correspondente) | Itens 2 e 3 | Pendente, obrigatório antes de qualquer oferta |
| Termos do contrato com o Asaas sobre indicação, afiliação e uso de marca | Não foi aberto | Pendente |
| Normas e instituições consultadas nas fontes primárias | Identificar o regime da instituição e o escopo de correspondência | Conferido em 03/12/2026 nos itens 1 e 2 |
| Cessionário, titular do recebível, repasse e responsabilidade contratual | Conferir o papel de cada conta, taxas e saldo em estorno ou recompra | Pendente de instrumento aplicável e homologação com o parceiro |
| Base legal LGPD e texto de consentimento específico para análise de crédito | Item 4 | Pendente |
| Pagamentos reais em produção com volume medido por prestador | Item 5 | Não existe hoje |
| Comunicação sem promessa de prazo ou taxa em nome da WorkEasy | PREAMBLE.md, seção 2 | A fazer |
| Análise tributária de eventual receita por indicação | Não pesquisado | Contador, a definir |

## 7. Riscos

- Regulatório: se houver intermediação de recursos ou remuneração com captação de crédito, o enquadramento como atividade financeira sem autorização (Lei 4.595, arts. 17 e 18). Risco alto se houver remuneração combinada com intermediação de recursos. Nenhuma sanção foi pesquisada.
- Consumidor: sem as informações do art. 52 e do art. 54-B na tela da WorkEasy, a comunicação fica incompleta. Responsabilidade solidária se a WorkEasy for representante do fornecedor (arts. 7, 25 e 34).
- Dados: uso de dados do app para score (LGPD, arts. 7, 9 e 20). Decisões automatizadas do Asaas que a WorkEasy não controla, mas cujas consequências recairiam sobre o app.
- Inadimplência: se a WorkEasy garantir, pagar ou reter valores, passa a ter risco de crédito. Sem garantia, o risco é reputacional, com prestador superendividado. A nota de alteração do art. 54-B cita a Lei 14.181/2021; o alcance sobre superendividamento não foi verificado.
- Dependência do parceiro: a página diz que as taxas são "padrão" e remete à conta. Mudanças de taxa ou de requisitos ficam fora do controle do app.
- Comunicação: qualquer promessa de prazo ("em até 2 dias úteis") ou de taxa, se publicada pela WorkEasy, vira oferta da WorkEasy. O PREAMBLE.md proíbe frases como "imediatamente" e "em até N horas".
- Parceiro: as fontes oficiais identificam a instituição de pagamento e a SCFI. A contratação depende da identificação da entidade e do cessionário no instrumento aplicável e da validação financeira por cobrança.

## 8. O que parece possível sem licença (a confirmar)

Hipótese mais estreita, que o advogado precisa confirmar:

- Um bloco informativo que diga, em linguagem neutra, que o prestador pode pedir antecipação diretamente ao Asaas, com link para a página oficial do Asaas. Sem comissão, sem receber ou reter valores, sem análise ou pré-análise de crédito pela WorkEasy, sem garantia, sem coleta de dados para o Asaas, e com aviso de que condições e decisão são do Asaas.

Fora dessa hipótese, precisa de parecer antes:

- Indicação remunerada; "elegibilidade" ou pré-análise calculada pelo app; simulação de taxa ou prazo; coleta de dados destinada ao parceiro; qualquer papel de correspondente.

Se o fluxo fizer da WorkEasy parte do contrato de crédito, garantidora ou responsável pela retenção de valores, submeter o novo papel a parecer específico à luz dos arts. 17 e 18 da Lei 4.595/1964 e das normas aplicáveis à modalidade. Esses papéis estão fora da hipótese atual.

## 9. Recomendação

1. Manter antecipação e crédito em pesquisa até obter parecer, condições contratuais, homologação do fluxo com o parceiro e um ciclo de pagamentos reais medido.
2. Antes de qualquer oferta, parecer de advogado com as perguntas abaixo. A ordem sugerida: primeiro o papel da WorkEasy (item 3), depois LGPD (item 4), depois o CDC (item 3.2).
3. Se o dono decidir avançar depois do parecer, começar pelo encaminhamento neutro do item 8, sem remuneração por indicação. Medir pelo menos um ciclo de pagamentos reais antes de pensar em oferta própria.
4. Não definir meta numérica sem dados próprios. Não publicar prazo ou taxa em nome da WorkEasy; citar o Asaas como fonte quando a informação for mencionada.
5. Manter fora do escopo qualquer papel de credor, garantidor ou retentor de valores.

## Perguntas para o profissional

1. Como enquadrar um link para a página do Asaas, sem comissão ou participação na contratação? Como o art. 12, V, se aplica se o fluxo passar a receber propostas?
2. Uma comissão por contrato fechado muda a resposta? Quando a indicação remunerada passa a ser intermediação de recursos ou remuneração de correspondente?
3. Com a transformação da antiga SCD em SCFI, qual entidade contrataria com a WorkEasy e quais regras incidem sobre a cessão no fluxo proposto?
4. Um prestador que toma crédito para a própria atividade profissional é consumidor (CDC, art. 2)? Se for, valem os deveres dos arts. 52 e 54-B, e em que formato?
5. Se a WorkEasy for considerada representante do fornecedor de crédito, ou "intermediário" (art. 54-B, caput), a responsabilidade solidária (arts. 7, parágrafo único, 25, §1º, e 34) a alcança?
6. Qual base legal da LGPD (art. 7, I, II, V ou X) serve para usar dados do app numa análise de crédito? Precisa de consentimento específico? Como cumprir a transparência do art. 9 e a revisão do art. 20?
7. A plataforma pode consultar bancos de dados de crédito (Lei 12.414/2011, texto vigente após a LC 166/2019)? Quais limites?
8. O contrato com o Asaas permite indicação de terceiros, comissão de afiliado e uso da marca Asaas na WorkEasy?
9. Quem seria o cedente, o cessionário e o responsável pela cobrança no instrumento aplicável? Como conciliar split, reserva, estorno e eventual recompra por beneficiário?
10. Quais frases sobre taxa e prazo do Asaas podem aparecer na WorkEasy sem caracterizar oferta própria?
11. Algum tratamento tributário muda se houver receita por indicação? Isso é para o contador; registrar a dúvida.

## Fontes consultadas na pesquisa inicial

Todas as fontes abertas em 2026-11-08, salvo indicação.

Abertas com conteúdo utilizável:

- https://asaas.com/antecipacao-de-recebiveis: página oficial do produto de antecipação do Asaas. Seções: recebíveis, requisitos, taxas, prazo, FAQ. Leitura por extração (WebFetch). Sem data de atualização na página.
- https://blog.asaas.com/?p=266806: post do próprio Asaas, "Publicado em 26 de abril de 2024", sobre a segunda emissão de FIDC de R$ 50 milhões. Fonte da própria empresa.
- https://blog.asaas.com/release/asaas-sociedade-de-credito-direto/?noamp=mobile: post do Asaas, "Publicado em 13 de agosto de 2024", sobre a licença de SCD. Fonte da própria empresa.
- https://blog.asaas.com/release/licenca-scfi/?noamp=mobile: post do Asaas, "Publicado em 20 de janeiro de 2026", sobre a licença de SCFI. Fonte da própria empresa.
- https://www.normasbrasil.com.br/norma/resolucao-5050-2022_438930.html: cópia de terceiro da Resolução CMN 5.050/2022, arts. 2, II; 7; 8; 10, I; 15; 22, I e IV; 34; 35. Não é o DOU.
- https://www2.camara.leg.br/legin/fed/lei/1990/lei-8078-11-setembro-1990-365086-normaatualizada-pl.html: Lei 8.078/1990 (CDC), versão consolidada. Arts. 2, caput; 7, parágrafo único; 25, §1º; 34; 52, caput e incisos I a V; 54-B, caput e §§ 1º e 2º. Nota de alteração do art. 54-B pela Lei 14.181/2021.
- https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html: Lei 13.709/2018 (LGPD), versão consolidada em HTML. Arts. 7, caput e incisos I, II, V e X; 9, caput; 20, caput e §1º. Ementa com redação da Lei 13.853/2019.
- https://www2.camara.leg.br/legin/fed/lei/1960-1969/lei-4595-31-dezembro-1964-353886-publicacaooriginal-1-pl.html: Lei 4.595/1964, publicação original. Arts. 17, caput; 18, caput e §1º. Não consolidado.
- https://www2.camara.leg.br/legin/fed/lei/2011/lei-12414-9-junho-2011-610758-norma-pl.html: Lei 12.414/2011, página de dados da norma. Sem o texto dos artigos; mostra alteração pela LC 166/2019.
- https://www.felsberg.com.br/cmn-aperfeicoa-regulacao-de-correspondentes-bancarios-no-brasil/: resumo de 23/08/2021 sobre a Res. CMN 4.935/2021. Fonte secundária, usada como apoio.

Consultadas só em resultado de busca, não abertas (marcadas [incerto] no texto):

- Res. CMN 4.656/2018, cópia do BCB (normativos.bcb.gov.br, Res_4656_v8_P.pdf): cabeçalho "revogado, a partir de 1º/1/2025, pela Resolução CMN nº 5.177, de 26/9/2024".
- Res. CMN 4.935/2021, art. 2, caput, §1º e §2º: trecho de busca de cópia do DOU (pesquisa.in.gov.br, 02/08/2021), não aberto.
- Res. CMN 5.159/2024 e Res. CMN 5.177/2024: menções em resultado de busca.
- Post do blog do Asaas de 2026 sobre SCFI e nota de FIDC III de R$ 300 milhões (outubro de 2026): resultado de busca, não aberto.
- Post do blog do Asaas sobre a licença de SCD datado de 2022: resultado de busca, não aberto; o post aberto é de 2024.
- Consulta a bureaus de crédito pelo Asaas: resultado de busca, não aberto.

Não abertas ou com falha:

- https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?tipo=Resolução%20CMN&numero=5177: retornou só o cabeçalho "Banco Central do Brasil". Resolução CMN 5.177/2024 não lida.
- https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50579/Res_4656_v8_P.pdf: PDF binário ilegível. Resolução CMN 4.656/2018 não lida.
- https://www.bcb.gov.br/content/publicacoes/air/Res%20CMN%204935%20AIR_Correspondentes_no_Pais.pdf: PDF binário ilegível (análise de impacto da Res. CMN 4.935/2021).
- https://www.bcb.gov.br/pre/normativos/res/2021/pdf/res_4935_v1_O.pdf: erro 404.
- https://static.poder360.com.br/2021/07/Resolu%C3%A7%C3%A3o-CMN-n4.935-de-29_7_2021.pdf: bloqueado pelo ambiente de leitura. Resolução CMN 4.935/2021 não lida.
- https://www.mattosfilho.com.br/unico/cmn-regras-contratacao-correspondentes/: erro 403.
- https://www.planalto.gov.br/ccivil_03/leis/l4595.htm e https://www.planalto.gov.br/ccivil_03/leis/l4595compilado.htm: "Acesso Negado". Versão consolidada da Lei 4.595 não lida.
- https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm: "Acesso Negado". CDC lido pela versão da Câmara.
- https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm e https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/L13709.htm: "Acesso Negado". LGPD lida pela versão da Câmara.
- https://www.in.gov.br/materia/-/asset_publisher/Kujrw0TZC2Mb/content/id/36849373/do1-2018-08-15-lei-no-13-709-de-14-de-agosto-de-2018-36849337: erro 502 em duas tentativas.
- https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.pdf: PDF binário ilegível (a versão HTML foi usada).
- Texto dos artigos da Lei 12.414/2011: não obtido nas páginas lidas.
