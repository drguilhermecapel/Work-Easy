# O22 · Rastreabilidade, replay e recuperação dos ensaios offline de IA

Registro de 3/12/2026, preparado pelo setor H a partir da base [`8cf0d54`](https://github.com/drguilhermecapel/Work-Easy/commit/8cf0d5475a38a2b9ebf15ee4bbb3c9528e6b9efa). Abrange os ensaios offline de [O20](20-roadmap-ia.md): o diagnóstico de busca de ocupações (IA-03.1) e a fidelidade do resumo de Cuidado (IA-08). Os modelos, as hipóteses, as amostras e as métricas continuam como estão. Este registro vincula cada resultado publicado ao commit que o registrou, reproduz a execução em ambiente limpo e ensaia rollback e recuperação. A reprodução foi feita pelo próprio executor e **não substitui o receptor independente exigido em O**.

## Capacidade e reservas

| Recurso | Situação em 3/12 | Uso por H | Condição de liberação |
|---|---|---|---|
| CPU do contêiner da sessão | 4 vCPU, 15 GiB de RAM, operador: esta sessão. Nenhum outro job em execução no contêiner. | Cerca de 2 min de CPU por replay completo (20 execuções × 3). | Liberada ao fim da sessão. Worktrees temporárias removidas após cada execução (`git worktree list` só mostra a cópia principal). |
| GPU | Indisponível no contêiner (`nvidia-smi` ausente). | Nenhum. Os ensaios são lexicais e não usam GPU. | Não se aplica. |
| Colab | Nenhuma conta, quota ou job do Colab é acessível a esta sessão. | Nenhum. | Operador, quota e orçamento de Colab precisam ser confirmados pelo responsável antes de qualquer alocação. |
| Armazenamento | Cerca de 60 GB livres no contêiner. | Menos de 1 MB versionado (manifesto, afirmações e relatórios). O detalhe por consulta (≈ 0,8 MB) fica fora do repositório e é regenerado pelo replay. | Saídas temporárias em diretório próprio, apagadas pelo SO. |
| Orçamento da API da Anthropic (IA-00) | US$ 10 aprovados para homologação, limite de US$ 0,10 por execução e reserva de US$ 0,022 ([O20](20-roadmap-ia.md#registro-de-execução-e-próximos-aceites)). | **Nenhum.** Os ensaios offline não chamam fornecedor e rodaram sem rede. | Novo consumidor exige confirmação do operador, do job ativo e do saldo pelo responsável de IA-00 (GUI-143). |

## Execuções reconciliadas

O [arquivo de afirmações](replay/ai-offline-claims.json) transcreve 46 resultados de O20. Cada afirmação traz o SHA completo do commit que a registrou e um trecho literal do documento naquele commit. O [manifesto congelado](replay/ai-offline-runs.manifest.json) registra 20 execuções por commit e amostra. Para cada uma, guarda árvore git de `apps/web`, comando, parâmetro, blob git e SHA-256 de cada arquivo do fechamento de importações (código, catálogo e casos), SHA-256 da saída e das listas por consulta, além das métricas.

| Commit de registro | Afirmações | Amostras executadas | Entradas por execução |
|---|---:|---|---:|
| [`ddfc0b4`](https://github.com/drguilhermecapel/Work-Easy/commit/ddfc0b4830c345a63dfaeb2549b4fcf4341e6f2f) · #84 | 10 | initial, qa | 9 |
| [`4115ef5`](https://github.com/drguilhermecapel/Work-Easy/commit/4115ef5d8e8d2b94d40a176e8fda5bb7911c03cf) · #113 | 7 | qa, validation | 10 |
| [`b2860b5`](https://github.com/drguilhermecapel/Work-Easy/commit/b2860b5a5f6f721131861c14e9825c16aa48bdac) · #135 | 12 | initial, qa, validation, intent | 10 |
| [`04e58be`](https://github.com/drguilhermecapel/Work-Easy/commit/04e58beb0b081ef8ce69ee7a2411a01081d74996) · #182 | 10 | initial, qa, validation, intent, context | 10 |
| [`0eef1de`](https://github.com/drguilhermecapel/Work-Easy/commit/0eef1de6a2a8ec04e249902342a1ef56b08ea245) · #187 | 4 | as cinco anteriores e lessons | 10 |
| [`d494eff`](https://github.com/drguilhermecapel/Work-Easy/commit/d494eff2867f266960850de9a84116c2b3ce69bb) · #179 | 3 | care | 5 |

Nos ensaios não há pesos treinados, transformação aprendida nem calibração. O "modelo" consiste nas regras dos scripts e dos módulos importados, e os dados são o catálogo versionado com os casos sintéticos do script. Os únicos parâmetros são o nome da amostra e os limites fixos no código. Os registros de O20 indicavam o comando, mas não o commit. Como "execute em `apps/web`" aponta para uma cópia mutável, o aceite passa a depender apenas dos SHAs, blobs e digests do manifesto.

## Replay em ambiente limpo

Contrato: Node 22 (igual ao CI), `TZ=America/Sao_Paulo`, `LANG=C.UTF-8`, ambiente vazio além de `PATH` e `HOME` temporário, sem rede (`unshare -n`). Cada execução usa uma worktree destacada criada a partir do objeto git do commit. A tolerância foi congelada em **0 absoluto**, porque são contagens inteiras de algoritmo determinístico, sem amostragem, relógio, rede ou semente.

| Verificação | Resultado |
|---|---|
| Afirmações confirmadas, com o trecho presente no documento do commit | **46/46**, diferença 0 em todas as métricas |
| Saída idêntica em duas execuções seguidas | 20/20 |
| Saída idêntica com `TZ=UTC` | 20/20 |
| Arquivos da worktree iguais aos objetos git | 20/20 execuções, todos os arquivos |
| Worktree sem alteração após a execução | 20/20 |
| Segundo replay contra o manifesto congelado | 0 diferença de árvore, entradas, saída ou listas por consulta |
| Controle negativo: um valor e um trecho adulterados | 2 falhas detectadas e saída com código 1 |

[Relatório do replay](replay/ai-offline-replay-report.json)

### Diferenças reais registradas

1. **Ambiente original não registrado.** O20 não informa versão do Node, sistema ou fuso das execuções originais. A equivalência foi demonstrada pelos resultados, e não pela identidade do ambiente. O replay usou Node v22.23.5 em linux-x64.
2. **Evolução das saídas entre commits.** Na mesma amostra, cada commit acrescenta uma variante ao JSON (por exemplo, `web_with_lesson_topic_fallback` em `0eef1de`) e altera os dois scripts. As métricas das variantes já existentes não mudaram em nenhuma transição. Os digests de saída diferem entre commits apenas por esse motivo.
3. **Sem deriva até `8cf0d54`.** De `0eef1de` e `d494eff` até a base, nenhum arquivo de entrada mudou e as saídas são idênticas.
4. **Limite do ensaio de Cuidado, já declarado em O20.** O validador aceita as 5 afirmações sem sustentação na fonte. O replay confirma o comportamento publicado e não altera o validador.
5. **Afirmações sem transcrição.** Explicações qualitativas por consulta (por exemplo, V25, V26 e V29) foram preservadas nas listas por consulta do replay, cujo digest consta no manifesto. Elas não viraram afirmações numéricas.

## Rollback e recuperação

| Ensaio | Procedimento | Resultado |
|---|---|---|
| Recuperação a partir do remoto | Clone novo de `github.com` sem checkout. Extração de `apps/web` com `git archive` em cada SHA do manifesto, sem o repositório local, e execução sem rede. | 20/20 com árvore, SHA-256 das entradas e SHA-256 da saída idênticos ao manifesto |
| Rollback da hipótese de aulas (`0eef1de`) | Restaurar os dois scripts de `04e58be` em uma worktree da base | Blobs idênticos aos de `04e58be`, saídas idênticas às congeladas para `04e58be`, 47/70 entre as três primeiras, 0/38 ambíguas com resultado, 20 consultas sem sugestão. A variante de aulas sumiu da saída |
| Controles preservados no rollback | Catálogo e ensaio de Cuidado | Blob do catálogo inalterado. Saída do ensaio de Cuidado idêntica à congelada |
| Retorno à base | Restaurar os scripts da base | Blobs idênticos aos da base, aulas com 8/10 e 0/4, worktree limpa |

[Relatório de recuperação](replay/ai-offline-recovery-report.json). O rollback foi exercitado em cópia isolada. Nada foi revertido na `main` nem em produção, e esses ensaios não têm implantação.

## Para N e O

- **N** recebe o manifesto, as afirmações e os dois relatórios como diagnóstico. Nenhuma métrica, amostra ou regra dos ensaios foi alterada. Uma mudança científica exige novo commit, nova afirmação ancorada no documento e novo congelamento (`freeze`), que só grava se todas as afirmações forem confirmadas.
- **O** deve repetir o replay como receptor independente, em máquina e conta próprias, sem usar os relatórios deste registro como prova. Em um clone novo, com Node 22: `cd apps/web && node scripts/replay-ai-offline-runs.mjs replay && node scripts/replay-ai-offline-runs.mjs recovery`. O aceite exige 46/46, 0 diferença contra o manifesto e código de saída 0. Para conferir que as afirmações não foram ajustadas aos resultados, O deve comparar os valores e trechos com `git show <sha>:apps/web/docs/operacao/20-roadmap-ia.md` de cada commit listado acima.

## Fora do escopo

Homologação com a API real (IA-00), dados de campo, modo sombra e aceite de Produto e Operações seguem em O20, GUI-143, GUI-146 e GUI-153. GPU e Colab ficam fora destes ensaios e não houve reserva.

[Script do replay](../../scripts/replay-ai-offline-runs.mjs) · [Afirmações](replay/ai-offline-claims.json) · [Manifesto](replay/ai-offline-runs.manifest.json)
