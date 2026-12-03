# Suplemento S2 · Métodos reprodutíveis

## Ambiente usado na reconciliação (03/12/2026)

| Item | Valor |
|---|---|
| Sistema | Linux x86_64 (contêiner efêmero) |
| Node.js | v22.23.5, com `--experimental-transform-types` |
| Python | 3.13 (`python3 -I`) |
| matplotlib | 3.11.2 (opcional; só para as figuras) |
| Revisão | `main` em `8cf0d54`; regras e conjuntos idênticos aos dos commits de origem |
| Catálogo | `apps/web/catalog/areas.json`, 1.710 ocupações, sha256 `e7c72b4b6fbe79ec477f997cdd1bc0caec5687359b67f02e4d0d81b700166035` |

O diagnóstico não usa rede, chave de API, banco de dados nem dependências de `node_modules`. Ele importa apenas
`utils/search.ts`, `supabase/functions/_shared/assist.ts`, `catalog/types.ts` e o próprio arquivo de casos.

## Passo 1 · Saídas brutas

```bash
cd apps/web
for s in initial qa validation intent context lessons; do
  node --experimental-transform-types scripts/diagnose-occupation-search.ts "$s" \
    > docs/pesquisa/ia-03-1-artigo/artefatos/saidas-brutas/"$s".json
done
sha256sum docs/pesquisa/ia-03-1-artigo/artefatos/saidas-brutas/*.json
```

Os sha256 devem coincidir com `S0_sha256_saidas_brutas.csv`. A saída é determinística, porque a ordenação desempata por
`localeCompare('pt-BR')`. Uma versão de ICU diferente poderia alterar desempates de nome. Na verificação, nenhuma divergência apareceu.

## Passo 2 · Tabelas e figuras

```bash
cd apps/web/docs/pesquisa/ia-03-1-artigo
python3 -I analise/gerar_tabelas_figuras.py
```

Gera `tabelas/tabela1..5`, `figuras/figura1..2` (PNG e PDF), `suplemento/S0` e `suplemento/S1`.

## Passo 3 · Verificação do congelamento (opcional)

Requer histórico completo (`git fetch --unshallow`).

```bash
for c in ddfc0b4 4115ef5 b2860b5 04e58be; do
  git worktree add --detach /tmp/wt-$c $c
  # rodar o Passo 1 dentro de /tmp/wt-$c/apps/web para os conjuntos que existiam no commit
done
```

Resultado em 03/12/2026: 14 execuções (commit × conjunto), 119 blocos de métricas e todas as listas por consulta idênticas às de `8cf0d54`.

## Mapeamento de nomes

| Artigo | Chave no JSON | Campo por consulta |
|---|---|---|
| A0 | `web` | `web` |
| A1 | `server_candidates` | `candidates` |
| A2 | `web_with_lexical_fallback` | `fallback` |
| A3 | `web_with_limited_lexical_fallback` | `limitedFallback` |
| A4 | `web_with_catalog_phrase_fallback` | `phraseFallback` |
| A5 | `web_with_catalog_phrase_terms_fallback` | `phraseTermsFallback` |
| H1 | `web_with_supported_phrase_fallback` | `supportedPhraseFallback` |
| H2 | `web_with_supported_phrase_and_intent_guard` | `intentGuardedFallback` |
| H3 | `web_with_focused_lexical_fallback` | `focusedFallback` |
| H4 | `web_with_lesson_topic_fallback` | `lessonAwareFallback` |

| Artigo | Argumento do script |
|---|---|
| S1 | `initial` |
| S2 | `qa` |
| S3 | `validation` |
| S4 | `intent` |
| S5 | `context` |
| S6 | `lessons` |

## Legenda de S1

Para consultas com intenção única, `acerto top-3` significa que um slug aceito apareceu nas três primeiras posições. `vazia` indica
lista vazia, e `erro` indica lista sem slug aceito entre as três primeiras. Para consultas sem intenção única, `abstenção` indica lista
vazia e `exposição` indica lista não vazia.
