---
title: "Regras lexicais com abstenção para classificar pedidos de serviço em português: ganhos de desenvolvimento que não se sustentaram em conjuntos posteriores"
subtitle: "Relatório técnico · auditoria retrospectiva de um diagnóstico offline com consultas sintéticas"
author: "Guilherme Capel Pasqua [afiliação a confirmar]"
date: "Versão do manuscrito 1.0 · 3 de dezembro de 2026 · não revisado por pares"
lang: pt-BR
---

# Resumo

**Contexto.** Plataformas de serviços precisam mapear a descrição livre do cliente para uma ocupação do catálogo e abster-se quando o pedido é vago, composto ou fora do escopo. No Work Easy, a busca publicada compara prefixos e trechos do nome e dos sinônimos de 1.710 ocupações. Entre 1º e 3 de dezembro de 2026, a equipe desenvolveu e avaliou regras lexicais de recuperação em sequência, sempre com consultas sintéticas.

**Pergunta.** Os ganhos dessas regras, medidos nos conjuntos usados para desenvolvê-las, se mantêm nos conjuntos criados depois de cada regra ser congelada?

**Métodos.** Auditoria retrospectiva de um registro de desenvolvimento versionado em git. Foram avaliadas 122 consultas sintéticas em português brasileiro, distribuídas em seis conjuntos: 80 com intenção única e 42 sem intenção única. Comparamos dez estratégias: a busca publicada (A0), o ranqueador de candidatos do servidor (A1), quatro variantes de recuperação definidas no primeiro ensaio (A2–A5) e quatro regras com abstenção, ajustadas em sequência (H1–H4). Os desfechos foram acerto entre as três primeiras posições, ausência de resultado e sugestão exibida para consulta sem intenção única. A divisão entre desenvolvimento e conjuntos posteriores foi definida depois dos resultados e é exploratória. As proporções vêm com IC95% de Wilson.

**Resultados.** A0 acertou 14/80 (18%; IC95% 11–27) e nunca sugeriu ocupação para consultas sem intenção única (0/42). A1 acertou 65/80 (81%), mas sugeriu para 41/42 (98%). Nas regras com abstenção, o acerto caiu do desenvolvimento para os conjuntos posteriores: H1, de 25/50 para 10/30; H2, de 31/59 para 4/21; H3, de 47/70 para 3/10. A exposição subiu de 3/22 para 8/20 em H1, de 0/31 para 2/11 em H2 e de 0/38 para 2/4 em H3. Nas mesmas consultas posteriores, nenhuma regra perdeu acerto de A0. Os ganhos foram de 9, 4 e 3 consultas, respectivamente. A1, sem ajuste, ficou estável (25/30 → 40/50). H4 não tem conjunto posterior.

**Conclusões.** Os números de desenvolvimento superestimam o desempenho das regras com abstenção. A evidência sintética não sustenta adotar nenhuma delas. Também não estima o desempenho com usuários reais. O próximo passo é uma amostra operacional anotada por duas pessoas, com rótulos travados antes de qualquer ajuste.

# Abstract (English)

We audited a version-controlled, sequential offline evaluation of lexical occupation-classification rules for a Brazilian Portuguese services marketplace (1,710 occupations; 122 synthetic queries in six sets: 80 with a single intent, 42 without). The deployed prefix/substring search reached top-3 accuracy of 14/80 (18%) with no suggestions on the 42 queries without a single intent. A generic candidate ranker reached 65/80 (81%) but suggested occupations for 41/42 of those queries. Abstaining rules tuned in sequence lost much of their development-set accuracy on sets created after they were frozen: H1 went from 25/50 to 10/30, H2 from 31/59 to 4/21 and H3 from 47/70 to 3/10. Exposures on queries without a single intent rose at the same time. The development/later split was defined post hoc, and the analysis is exploratory. No real user data were used. Development-set figures overstate performance, and the synthetic evidence does not support deploying any rule.

# 1. Introdução

O primeiro passo de um pedido de serviço é saber qual profissional atende a descrição. "Minha pia está vazando" pede um encanador. "Não sei" pede esclarecimento. "Trocar a fechadura e pintar o quarto" combina dois serviços. A busca por nome e sinônimo resolve bem consultas curtas, mas falha em descrições naturais. Ranqueadores mais permissivos recuperam mais e, por outro lado, sugerem ocupações quando deveriam se abster.

No Work Easy, o roadmap de IA (O20, 29/11/2026) previa comparar a busca atual com uma melhoria lexical e só testar busca semântica "se houver falha relevante e medível". O ensaio seguiu em ciclos curtos. Cada falha observada motivou uma regra nova e um conjunto sintético novo. Esse modo de trabalho reutiliza os mesmos dados para escolher e medir as regras, um risco conhecido em avaliação de sistemas de recuperação. Como cada regra foi congelada em commit e nunca alterada depois, o histórico permite medir o desempenho de cada uma nos conjuntos escritos depois dela.

**Objetivo.** Quantificar a diferença de desempenho de cada estratégia entre os conjuntos de desenvolvimento e os conjuntos posteriores ao seu congelamento, e descrever o compromisso entre cobertura e abstenção nas 122 consultas.

# 2. Métodos

## 2.1 Desenho

Estudo retrospectivo e descritivo de um registro de desenvolvimento de software. Não envolveu participantes humanos nem dados pessoais. A comparação entre a busca atual e a melhoria lexical estava prevista no cartão IA-03.1 (commit `7f817b8`, 29/11/2026). Os desfechos foram escritos no primeiro ensaio (01/12) e não mudaram depois. Esta auditoria, os recortes por período, a comparação pareada e os intervalos de confiança foram definidos em 03/12, com todos os resultados conhecidos. O documento `01-protocolo-reconciliado.md` registra a cronologia e os desvios.

## 2.2 Catálogo

O catálogo versionado (`apps/web/catalog/areas.json`, sha256 `e7c72b4b…66035`) contém 1.710 ocupações, cada uma com nome, slug e lista de sinônimos. Ele não mudou durante o período avaliado.

## 2.3 Consultas e rótulos

Seis conjuntos sintéticos em português brasileiro, escritos pela equipe de engenharia com assistência de IA generativa (Tabela 1). Cada consulta recebeu um conjunto de slugs aceitos. Uma consulta pode aceitar mais de uma ocupação; 5 das 80 aceitam. As consultas sem intenção única ficaram com rótulo vazio. Esse grupo reúne pedidos vagos, pedidos com vários serviços e pedidos fora do escopo, como cancelamento, compra de produto e perguntas gerais. Houve um anotador e nenhuma medida de concordância. Nenhum texto veio de usuário real. O conjunto S2 reproduz descrições de um ensaio de QA registrado no rastreador interno.

**Tabela 1.** Conjuntos sintéticos, na ordem de criação.

| Conjunto | Criado (BRT) | Commit | Consultas | Intenção única | Sem intenção única |
|---|---|---|---:|---:|---:|
| S1 Inicial | 01/12 12:06 | `ddfc0b4` | 24 | 18 | 6 |
| S2 QA | 01/12 12:06 | `ddfc0b4` | 18 | 12 | 6 |
| S3 Validação | 02/12 18:22 | `4115ef5` | 30 | 20 | 10 |
| S4 Intenção | 02/12 23:04 | `b2860b5` | 18 | 9 | 9 |
| S5 Contexto | 03/12 10:57 | `04e58be` | 18 | 11 | 7 |
| S6 Aulas | 03/12 12:07 | `0eef1de` | 14 | 10 | 4 |
| **Total** | | | **122** | **80** | **42** |

## 2.4 Estratégias comparadas

- **A0 · Busca web publicada.** Pontua correspondência exata, prefixo e trecho do nome e dos sinônimos normalizados e retorna até 8 resultados.
- **A1 · Candidatos do servidor.** Soma pontos por expressão contida no texto, termo exato e radical de cinco letras e retorna até 20 resultados. Em produção, essa lista alimenta um modelo de linguagem que escolhe a ocupação. Aqui só a lista foi avaliada.
- **A2–A5 (01/12).** A0 com recuperação quando a lista fica vazia. A2 usa a lista de A1. A3 faz o mesmo, mas só com dois ou mais termos distintos. A4 exige uma expressão contígua do catálogo. A5 aceita os termos da expressão em qualquer ordem.
- **H1 (02/12).** Recuperação por expressão do catálogo com pelo menos dois termos presentes e no máximo um ausente. Abstém-se em caso de empate.
- **H2 (02/12).** H1 com uma guarda. A regra se abstém quando o texto cancela ou remarca um atendimento existente ou quando traz ações em trechos distintos com listas de ocupações disjuntas.
- **H3 (03/12).** Recuperação focada. Preserva termos curtos (TV, PC, ar, pó), normaliza algumas formas verbais e usa o último pedido explícito do texto. Desempata pela sobreposição com o nome, abstém-se em empate exato e acrescenta guardas para cancelamento, indecisão e compra de produto.
- **H4 (03/12).** H3 com o tema da aula: troca a sugestão genérica de professor particular pela aula do tema citado.

O código está em `apps/web/scripts/diagnose-occupation-search.ts`. Nenhuma regra mudou depois de introduzida. A reexecução de quatro commits históricos reproduziu todos os resultados por consulta, com zero divergências.

## 2.5 Desfechos

Nas consultas com intenção única: acerto na 1ª posição, entre as três primeiras e em toda a lista, além da lista vazia. Nas consultas sem intenção única: sugestão exibida, ou seja, lista não vazia, chamada aqui de exposição indevida. O desfecho principal deste relatório é o acerto entre as três primeiras posições, junto com a exposição.

## 2.6 Análise

Para cada estratégia, os conjuntos que já existiam quando ela foi congelada, incluindo o do mesmo commit, formam o **desenvolvimento**. Os criados depois formam os **posteriores**. A0–A5 têm S1–S2 como desenvolvimento e S3–S6 como posteriores. H4 não tem conjunto posterior. As contagens foram somadas em cada recorte, com IC95% de Wilson. A comparação pareada com A0 conta as consultas em que só a estratégia acerta, só A0 acerta, ambas acertam ou nenhuma acerta. Nenhum teste de hipótese foi feito: a amostra é pequena, os conjuntos não são independentes e a análise é exploratória.

## 2.7 Reprodutibilidade

Em `apps/web`, com Node.js 22: `node --experimental-transform-types scripts/diagnose-occupation-search.ts <conjunto>`, onde `<conjunto>` é initial, qa, validation, intent, context ou lessons. As saídas JSON versionadas e seus sha256 estão no pacote. As tabelas e figuras são geradas por `analise/gerar_tabelas_figuras.py` (Python 3, matplotlib opcional). O Suplemento S2 descreve o procedimento.

# 3. Resultados

## 3.1 Compromisso entre cobertura e abstenção

Nas 122 consultas (Tabela 2, Figura 2), A0 acertou 14/80 (18%; IC95% 11–27) entre as três primeiras e ficou sem resultado em 66/80 (82%). Em compensação, não sugeriu nada nas consultas sem intenção única (0/42; IC95% 0–8). A1 acertou 65/80 (81%; 71–88) e chegou a 76/80 em toda a lista, mas sugeriu ocupação em 41/42 (98%; 88–100). A2 e A3 herdaram esse comportamento. As regras com abstenção ficaram entre os dois extremos. Esses agregados misturam dados de desenvolvimento e não medem generalização.

**Tabela 2.** Desempenho nas 122 consultas (inclui dados de desenvolvimento).

| Estratégia | Acerto top-3 (n=80) | Intenção única sem resultado (n=80) | Sugestão sem intenção única (n=42) |
|---|---|---|---|
| A0 Busca publicada | 14 (18%; 11–27) | 66 (82%; 73–89) | 0 (0%; 0–8) |
| A1 Candidatos do servidor | 65 (81%; 71–88) | 0 (0%; 0–5) | 41 (98%; 88–100) |
| A2 A0 + A1 quando vazia | 66 (82%; 73–89) | 0 (0%; 0–5) | 41 (98%; 88–100) |
| A3 A2 com ≥2 termos | 65 (81%; 71–88) | 1 (1%; 0–7) | 39 (93%; 81–98) |
| A4 Expressão contígua | 23 (29%; 20–39) | 49 (61%; 50–71) | 7 (17%; 8–31) |
| A5 Expressão em qualquer ordem | 33 (41%; 31–52) | 42 (52%; 42–63) | 9 (21%; 12–36) |
| H1 Expressão com abstenção | 35 (44%; 33–55) | 40 (50%; 39–61) | 11 (26%; 15–41) |
| H2 H1 + guarda de intenção | 35 (44%; 33–55) | 40 (50%; 39–61) | 2 (5%; 1–16) |
| H3 Contexto e termos curtos | 50 (62%; 52–72) | 20 (25%; 17–35) | 2 (5%; 1–16) |
| H4 H3 + tema de aulas | 57 (71%; 61–80) | 20 (25%; 17–35) | 0 (0%; 0–8) |

Valores: n (%; IC95% de Wilson).

## 3.2 Desenvolvimento versus conjuntos posteriores

O acerto entre as três primeiras caiu em todas as regras com abstenção que têm conjunto posterior (Tabela 3, Figura 1). Os intervalos são largos, e em H3 o recorte posterior tem só 10 e 4 consultas. A1 e A2 caíram pouco. A0 também caiu, de 10/30 para 4/50: os conjuntos posteriores foram escritos com descrições mais longas e naturais e são mais difíceis para qualquer correspondência lexical.

**Tabela 3.** Acerto top-3 e exposição por recorte (análise exploratória, definida após os resultados).

| Estratégia | Desenvolvimento | Top-3 desenv. | Exposição desenv. | Top-3 posteriores | Exposição posteriores |
|---|---|---|---|---|---|
| A0 | S1–S2 | 10/30 (33%; 19–51) | 0/12 (0%; 0–24) | 4/50 (8%; 3–19) | 0/30 (0%; 0–11) |
| A1 | S1–S2 | 25/30 (83%; 66–93) | 11/12 (92%; 65–99) | 40/50 (80%; 67–89) | 30/30 (100%; 89–100) |
| A2 | S1–S2 | 26/30 (87%; 70–95) | 11/12 (92%; 65–99) | 40/50 (80%; 67–89) | 30/30 (100%; 89–100) |
| A3 | S1–S2 | 25/30 (83%; 66–93) | 9/12 (75%; 47–91) | 40/50 (80%; 67–89) | 30/30 (100%; 89–100) |
| A4 | S1–S2 | 10/30 (33%; 19–51) | 0/12 (0%; 0–24) | 13/50 (26%; 16–40) | 7/30 (23%; 12–41) |
| A5 | S1–S2 | 11/30 (37%; 22–54) | 0/12 (0%; 0–24) | 22/50 (44%; 31–58) | 9/30 (30%; 17–48) |
| H1 | S1–S3 | 25/50 (50%; 37–63) | 3/22 (14%; 5–33) | 10/30 (33%; 19–51) | 8/20 (40%; 22–61) |
| H2 | S1–S4 | 31/59 (53%; 40–65) | 0/31 (0%; 0–11) | 4/21 (19%; 8–40) | 2/11 (18%; 5–48) |
| H3 | S1–S5 | 47/70 (67%; 56–77) | 0/38 (0%; 0–9) | 3/10 (30%; 11–60) | 2/4 (50%; 15–85) |
| H4 | S1–S6 | 57/80 (71%; 61–80) | 0/42 (0%; 0–8) | — | — |

## 3.3 Comparação pareada com a busca publicada

Nas mesmas consultas posteriores, nenhuma regra perdeu acerto de A0 (Tabela 4). H1 acrescentou 9 acertos em 30 consultas, H2 acrescentou 4 em 21 e H3 acrescentou 3 em 10. Em troca, as três sugeriram ocupação em consultas sem intenção única, onde A0 se absteve: H1 em 8 de 20, H2 em 2 de 11 e H3 em 2 de 4. Portanto, as regras acrescentam cobertura fora do desenvolvimento, mas o tamanho do ganho e a abstenção medidos no desenvolvimento não se repetiram.

**Tabela 4.** Comparação pareada com A0 nas mesmas consultas.

| Estratégia | Recorte | Só a estratégia acerta | Só A0 acerta | Ambas | Nenhuma | Sugestão sem intenção única: estratégia / A0 |
|---|---|---:|---:|---:|---:|---|
| A1 | desenvolvimento (S1–S2) | 16 | 1 | 9 | 4 | 11/12 / 0/12 |
| A1 | posteriores (S3–S6) | 36 | 0 | 4 | 10 | 30/30 / 0/30 |
| H1 | desenvolvimento (S1–S3) | 12 | 0 | 13 | 25 | 3/22 / 0/22 |
| H1 | posteriores (S4–S6) | 9 | 0 | 1 | 20 | 8/20 / 0/20 |
| H2 | desenvolvimento (S1–S4) | 17 | 0 | 14 | 28 | 0/31 / 0/31 |
| H2 | posteriores (S5–S6) | 4 | 0 | 0 | 17 | 2/11 / 0/11 |
| H3 | desenvolvimento (S1–S5) | 33 | 0 | 14 | 23 | 0/38 / 0/38 |
| H3 | posteriores (S6) | 3 | 0 | 0 | 7 | 2/4 / 0/4 |
| H4 | desenvolvimento (S1–S6) | 43 | 0 | 14 | 23 | 0/42 / 0/42 |

## 3.4 Falhas observadas

Em S6, conjunto posterior a H3, H3 trocou seis pedidos de aula de tema específico pela ocupação genérica "professor particular". Também classificou o pedido de aula de edição de vídeo como serviço de edição e sugeriu "professor particular" para dois pedidos indecisos ("Excel ou espanhol"; "entre xadrez e piano"). H4 foi escrita para esse padrão e acertou 8/10 em S6, que é seu próprio conjunto de desenvolvimento. Os pedidos de aula de edição de vídeo (L03) e de golfe (L12) continuaram errados. Em S3, H1 sugeriu uma única ocupação para dois pedidos com dois serviços (V25, V26) e para um cancelamento (V29), e classificou a limpeza pós-obra (V20) como empreiteiro. H2 foi escrita depois disso. O Suplemento S1 lista o resultado de cada consulta.

# 4. Discussão

## 4.1 Achados principais

1. A busca publicada quase não reconhece descrições naturais: 18% de acerto entre as três primeiras nas 122 consultas e 8% nos conjuntos posteriores. Em compensação, nunca sugere ocupação para consultas sem intenção única.
2. O ranqueador genérico do servidor recupera a maior parte das intenções e manteve o desempenho nos conjuntos posteriores. Ele não se abstém. Em produção, a abstenção fica a cargo do modelo de linguagem que escolhe entre os candidatos, e esse modelo não foi avaliado aqui.
3. Cada regra com abstenção parecia melhor que a anterior quando medida nos conjuntos usados para escrevê-la. Nos conjuntos escritos depois, o acerto caiu e a exposição voltou a aparecer. Os valores do documento interno (por exemplo, 47/70 para H3) são estimativas de desenvolvimento, não de generalização.

## 4.2 Interpretação

O padrão é compatível com ajuste excessivo a conjuntos pequenos, reutilizados em ciclos curtos: cada regra corrigiu as falhas que motivaram sua criação. Há uma explicação concorrente. Os conjuntos posteriores foram escritos para sondar falhas e são mais difíceis, o que também derrubou A0. A comparação pareada separa as duas leituras em parte. As regras ainda superam A0 nas consultas posteriores, mas com ganho menor e com perda de abstenção. Com 10 a 30 consultas por recorte, os intervalos se sobrepõem e o tamanho do efeito é incerto.

## 4.3 Implicações práticas

- Nenhuma regra lexical deve ser adotada com base nesta evidência. O resultado também não autoriza abrir a hipótese semântica pela regra de O20, pois as falhas foram medidas em amostra sintética e não em operação.
- A decisão seguinte depende de uma amostra operacional autorizada, anotada por duas pessoas com rótulos travados antes de qualquer ajuste, e de um conjunto de teste reservado que ninguém consulte durante o desenvolvimento.
- Relatórios internos devem separar desempenho de desenvolvimento e de teste.

## 4.4 Limitações

- **Validade externa.** Todas as consultas são sintéticas e foram escritas pela própria equipe com assistência de IA generativa. A distribuição real de pedidos é desconhecida.
- **Rótulos.** Houve um anotador e nenhuma medida de concordância. Os rótulos aceitam vários slugs em 5 consultas.
- **Independência.** Os conjuntos posteriores foram escritos pelo mesmo processo e com conhecimento das falhas anteriores. Não equivalem a um teste reservado.
- **Análise post hoc.** O recorte por período, a comparação pareada e os intervalos foram definidos depois dos resultados.
- **Tamanho.** Há de 4 a 30 consultas por célula e nenhum cálculo amostral.
- **Escopo.** O modelo de linguagem do pipeline de produção, a seleção de prestadores e os desfechos de contratação não foram avaliados.
- **Ordem dentro do commit.** Não é possível provar se cada rótulo foi escrito antes da regra introduzida no mesmo commit.

# 5. Conclusão

Em 122 consultas sintéticas, as regras lexicais com abstenção pareceram melhores quanto mais eram ajustadas. Esse ganho encolheu nos conjuntos escritos depois de cada regra. A busca publicada é segura, mas tem cobertura baixa. O ranqueador do servidor cobre bem, mas não se abstém. A evidência não sustenta nenhuma mudança na busca em produção. Ela sustenta trocar o ajuste em ciclos curtos sobre dados sintéticos por uma amostra operacional autorizada, com anotação dupla e um conjunto de teste reservado.

# Declarações

**Autoria e contribuições (CRediT).** A confirmar pelo autor antes da submissão; ver `submissao/declaracoes.md`.

**Conflito de interesses.** O autor é titular do software avaliado (Work Easy), distribuído sob licença proprietária, e tem interesse comercial no produto.

**Financiamento.** Nenhum financiamento externo declarado. Confirmar.

**Uso de IA generativa.** O código do diagnóstico, as consultas sintéticas, os rótulos, as tabelas, as figuras e a minuta deste texto foram produzidos com o assistente de IA generativa Claude (Anthropic), sob direção do autor. A IA não é autora. O autor responde pelo conteúdo. O registro detalhado está em `submissao/declaracoes.md`.

**Ética.** O estudo não envolveu participantes humanos nem dados pessoais e usou apenas textos sintéticos e código. Por isso, não foi submetido a Comitê de Ética em Pesquisa (Res. CNS 466/2012 e 510/2016).

**Disponibilidade de dados e código.** As 122 consultas, os rótulos, as saídas por consulta, os sha256 e o script de análise acompanham este relatório como suplementos. O código avaliado e o catálogo podem ser consultados no repositório público github.com/drguilhermecapel/Work-Easy (commit `8cf0d54`), sob licença proprietária. A reutilização depende de autorização do titular; ver `submissao/declaracoes.md`.

# Suplementos

- **S0** · `suplemento/S0_sha256_saidas_brutas.csv`: integridade das saídas brutas.
- **S1** · `suplemento/S1_resultados_por_consulta.csv`: 122 consultas, rótulos e resultado de A0, A1 e H1–H4.
- **S2** · `suplemento/S2_metodos_reprodutiveis.md`: ambiente, comandos e verificação.
- **Tabelas completas** · `tabelas/` (regra × conjunto, D1–D3 em todas as posições).
- **Protocolo reconciliado** · `01-protocolo-reconciliado.md`.

**Figura 1.** Acerto entre as três primeiras posições e sugestão exibida sem intenção única, por estratégia, nos conjuntos de desenvolvimento (azul) e nos criados depois do congelamento (vermelho). IC95% de Wilson. `figuras/figura1_desenvolvimento_vs_posteriores.png`

![Figura 1](figuras/figura1_desenvolvimento_vs_posteriores.png)

**Figura 2.** Compromisso entre cobertura e exposição nas 122 consultas, incluindo dados de desenvolvimento. `figuras/figura2_cobertura_vs_exposicao.png`

![Figura 2](figuras/figura2_cobertura_vs_exposicao.png)
