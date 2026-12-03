# IA-03.1 · Pacote científico (relatório técnico)

**Estado editorial em 03/12/2026: manuscrito 1.0 concluído como minuta. Não depositado, não submetido, não aceito, não publicado.**
O depósito depende das decisões do autor listadas em [`submissao/declaracoes.md`](submissao/declaracoes.md) e da autorização
expressa para publicar ([`submissao/registro-de-submissao.md`](submissao/registro-de-submissao.md)).

## Pergunta e resposta curta

Os ganhos das regras lexicais de classificação de ocupações, medidos nos conjuntos sintéticos usados para desenvolvê-las, se
mantêm nos conjuntos escritos depois? **Não integralmente.** Nos conjuntos posteriores, o acerto entre as três primeiras posições
caiu (H3: 47/70 → 3/10) e a exposição em consultas sem intenção única reapareceu (H3: 0/38 → 2/4). Mesmo assim, as regras ainda
acrescentaram acertos em relação à busca publicada. A evidência é sintética e a análise é exploratória. Ela não sustenta mudar a busca
em produção.

## Conteúdo

| Arquivo | O que é |
|---|---|
| [`00-inventario-de-evidencias.md`](00-inventario-de-evidencias.md) | Quais frentes do repositório sustentam um manuscrito, e por quê |
| [`01-protocolo-reconciliado.md`](01-protocolo-reconciliado.md) | O que era previsto e o que foi exploratório, cronologia por commit, desvios e versões |
| [`manuscrito.md`](manuscrito.md) / `manuscrito.pdf` | Relatório técnico em português, com resumo em inglês |
| `tabelas/` | Tabelas 1–5 (MD e CSV), geradas pelo script |
| `figuras/` | Figuras 1–2 (PNG e PDF), geradas pelo script |
| `suplemento/` | S0 (sha256), S1 (122 consultas com resultado), S2 (métodos reprodutíveis) |
| `artefatos/saidas-brutas/` | Saída JSON do diagnóstico para cada conjunto |
| `analise/gerar_tabelas_figuras.py` | Gera tabelas, figuras e suplementos a partir das saídas brutas |
| `submissao/` | Declarações, canal e checklist (Zenodo), registro de submissão |

## Reproduzir

```bash
cd apps/web
for s in initial qa validation intent context lessons; do
  node --experimental-transform-types scripts/diagnose-occupation-search.ts "$s" > docs/pesquisa/ia-03-1-artigo/artefatos/saidas-brutas/"$s".json
done
cd docs/pesquisa/ia-03-1-artigo && python3 -I analise/gerar_tabelas_figuras.py
pandoc manuscrito.md -s --resource-path=. -o manuscrito.html  # PDF: imprimir o HTML (ver S2)
```

Este pacote apenas reexecuta o diagnóstico existente. Não cria consultas, rótulos ou regras, e não abre avaliação nova.
