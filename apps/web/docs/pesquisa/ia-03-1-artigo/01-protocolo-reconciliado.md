# Protocolo e plano estatístico reconciliados · IA-03.1

Reconciliação retrospectiva, redigida em 03/12/2026, **depois** de todos os resultados conhecidos. Não existe protocolo registrado
nem plano estatístico congelado antes da coleta. Este documento separa o que estava escrito antes de cada resultado do que foi
decidido depois, a partir do histórico git de `main` (clone completo, sem `--depth`).

## 1. O que estava pré-especificado

Fonte: cartão IA-03.1 em `apps/web/docs/operacao/20-roadmap-ia.md`, criado no commit `7f817b8` (29/11/2026 21:45 UTC),
antes do primeiro ensaio (01/12).

| Elemento | Texto e momento | Situação |
|---|---|---|
| Objetivo (29/11, prévio) | "Avaliar consultas vazias, sinônimos e erros de linguagem com amostra anotada. Comparar busca atual e melhoria lexical." | Cumprido parcialmente: amostra **sintética**, não operacional |
| Regra de decisão (29/11, prévia) | "Só levar semântica/híbrida a teste se houver falha relevante e medível." | Não aplicada formalmente; nenhum limiar numérico foi definido |
| Desfechos (01/12, junto dos primeiros resultados, `ddfc0b4`) | Acerto nas primeiras posições; consultas sem resultado; sugestões em entradas ambíguas | Escritos com o primeiro ensaio, **não antes**; mantidos sem alteração como D1–D3 em todos os ensaios seguintes |
| Amostra (01/12, `ddfc0b4`) | "Conjunto de validação separado, anotado por Produto e Operações" | **Desvio**: Produto e Operações nunca anotaram; não há amostra de campo |

Não havia tamanho amostral, hipótese numérica, limiar de sucesso, método de anotação, nem número de anotadores.

## 2. Desfechos (definições operacionais do script)

Para cada consulta, o rótulo é um conjunto de slugs aceitos (pode ter mais de um) ou vazio ("sem intenção única": pedir esclarecimento,
vários serviços ou fora do escopo).

- **D1 · Acerto top-k** (k = 1, 3, toda a lista): proporção das consultas com intenção única em que algum slug aceito aparece nas k primeiras posições.
- **D2 · Intenção única sem resultado**: proporção das consultas com intenção única em que a lista é vazia.
- **D3 · Exposição indevida**: proporção das consultas sem intenção única em que a lista não é vazia.

Fonte: função `evaluate` em `apps/web/scripts/diagnose-occupation-search.ts`.

## 3. Cronologia: conjuntos e regras

Catálogo fixo: `apps/web/catalog/areas.json`, 1.710 ocupações, sha256 `e7c72b4b6fbe79ec477f997cdd1bc0caec5687359b67f02e4d0d81b700166035`,
sem alteração entre `ddfc0b4` e `8cf0d54`. As funções `searchOccupations` (`apps/web/utils/search.ts`) e `rankOccupations`/`tokens`
(`apps/web/supabase/functions/_shared/assist.ts`) não mudaram no período.

| Commit (PR) | Data/hora (BRT) | Conjuntos introduzidos | Regras introduzidas |
|---|---|---|---|
| `ddfc0b4` (#84) | 01/12 12:06 | S1 Inicial (24), S2 QA (18) | A0–A5 |
| `4115ef5` (#113) | 02/12 18:22 | S3 Validação (30) | H1 |
| `b2860b5` (#135) | 02/12 23:04 | S4 Intenção (18) | H2 |
| `04e58be` (#182) | 03/12 10:57 | S5 Contexto (18) | H3 |
| `0eef1de` (#187) | 03/12 12:07 | S6 Aulas (14) | H4 |

Cada regra entrou no mesmo commit que um conjunto novo; a ordem dentro do commit (rótulo antes ou depois da regra) **não é
verificável**. O comentário do código chama S3 de "holdout", mas S3 foi usado para motivar H2–H4. O texto de O20 declara que S5 e S6
"foram consultadas durante o ajuste".

**Congelamento verificado.** Rodamos cada commit histórico (`ddfc0b4`, `4115ef5`, `b2860b5`, `04e58be`) em worktree isolada sobre os
conjuntos que existiam nele e comparamos com a execução em `8cf0d54`: 119 blocos de métricas e todas as listas por consulta idênticas
(0 divergências). Nenhuma regra nem rótulo foi alterado depois de introduzido.

## 4. Classificação das análises

| Análise | Classe | Justificativa |
|---|---|---|
| D1–D3 de A0 vs. regras lexicais, por conjunto | **Prevista na comparação** (29/11); desfechos fixados no primeiro ensaio (01/12) | A comparação consta do cartão de 29/11; os desfechos não mudaram depois de 01/12 |
| Recorte "desenvolvimento vs. conjuntos posteriores" | **Exploratória, post hoc** | Definido nesta reconciliação, após todos os resultados |
| Comparação pareada com A0 nas mesmas consultas | **Exploratória, post hoc** | Idem |
| IC95% de Wilson | **Exploratória** (descrição de incerteza) | Sem teste de hipótese; nenhum valor-p é reportado |
| Agregado das 122 consultas | **Descritiva** | Mistura dados de desenvolvimento; não estima generalização |

Recorte por regra: "desenvolvimento" = conjuntos que existiam quando a regra foi congelada, inclusive o do mesmo commit;
"posteriores" = conjuntos criados depois. Os posteriores **não** são amostra independente: foram escritos pelo mesmo processo,
para sondar falhas conhecidas.

## 5. Desvios e lacunas

1. Amostra sintética em vez de operacional; nenhuma consulta de usuário real.
2. Anotação por um único processo (engenharia, assistida por IA generativa), sem segundo anotador nem concordância medida.
3. O conjunto chamado de "holdout" (S3) foi reutilizado no desenvolvimento de H2–H4.
4. Nenhuma regra de parada, limiar de sucesso ou tamanho amostral prévio.
5. O classificador em produção usa um LLM sobre os candidatos de A1; o LLM **não** foi avaliado (homologação IA-00 pendente).
6. A1 é avaliado como lista de candidatos, não como interface exibida ao usuário.

## 6. Versões

| Item | Valor |
|---|---|
| Revisão de referência | `main` em `8cf0d54` (03/12/2026) |
| Node.js | v22.23.5 (`--experimental-transform-types`) |
| Python (tabelas e figuras) | 3.13, matplotlib 3.11.2 |
| Saídas brutas | `artefatos/saidas-brutas/*.json`, sha256 em `suplemento/S0_sha256_saidas_brutas.csv` |

Esta reconciliação reexecutou apenas o script existente. Não criou consultas, rótulos nem regras, e não consultou nenhuma
avaliação protegida.
