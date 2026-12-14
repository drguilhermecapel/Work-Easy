# Recuperação e rollback conferidos em 13/12/2026

## Escopo e conclusão

Conferência somente leitura no GitHub, Linear e Supabase do WorkEasy. Foram consultados código, histórico de publicação, logs de testes e metadados agregados. Nenhum conteúdo de cadastro ou arquivo privado foi exportado. Nenhuma publicação, reversão ou restauração foi executada.

O SHA `571e068c94a473c81d649badae76d0df54ca830b` é o candidato anterior comprovado para o site e as Edge Functions. Ele tem publicação hospedada bem-sucedida, CI aprovada e monitor posterior confirmando o domínio canônico. A evidência sustenta a escolha de recuperação de código. A reversão para essa revisão ainda não foi ensaiada contra o banco atual.

A recuperação integral de produção permanece sem evidência de backup disponível, destino isolado e restauração validada. Há ensaios sintéticos bem-sucedidos de Auth, perfis, Storage e reconciliação de pagamento.

## Revisões e publicações comprovadas

Todos os horários desta tabela são de 13/12/2026 em São Paulo, UTC−03.

| Componente | Revisão e identificação | Evidência conferida |
|---|---|---|
| Revisão anterior | `571e068c94a473c81d649badae76d0df54ca830b` | Ancestral imediato da revisão publicada seguinte. [Comparação](https://github.com/drguilhermecapel/Work-Easy/compare/571e068c94a473c81d649badae76d0df54ca830b...6bfbcdd7b27b0abc58a5b6ab3df2e8e76b312066) |
| CI anterior | Execução `49142770632` | Quatro jobs aprovados. [Web CI](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49142770632) |
| Backend anterior | Execução `49142807622`, job `151171421475`, projeto `hlzdgbxygtaklqaoihlq` | Log registrou o SHA anterior, aplicação de `20261213120000_ops_watch.sql` e publicação das 29 funções. Última função publicada às 14h54. [Publicação Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49142807622/job/151171421475) |
| Site anterior | Execução `49142843501`, job `151173348549`, projeto Pages `workeasy-53t` | Publicação concluída às 15h00, endereço [0736b726.workeasy-53t.pages.dev](https://0736b726.workeasy-53t.pages.dev). O log confirmou o domínio canônico servindo o SHA anterior. [Publicação web](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49142843501/job/151173348549) |
| Monitor após a publicação anterior | Execução `49147002074`, job `151184921042` | Às 15h28 confirmou `571e068c94a473c81d649badae76d0df54ca830b` no domínio canônico e oito rotas HTTP 200. [Monitor](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49147002074/job/151184921042) |
| Revisão publicada seguinte | `6bfbcdd7b27b0abc58a5b6ab3df2e8e76b312066`, PR #229 | Uma revisão à frente, duas migrações novas e nova função `ride-geocode`. [Comparação de código](https://github.com/drguilhermecapel/Work-Easy/compare/571e068c94a473c81d649badae76d0df54ca830b...6bfbcdd7b27b0abc58a5b6ab3df2e8e76b312066) |
| Backend seguinte | Execução `49156652328`, job `151215698168` | Migrações `20261213130000` e `20261213130100` aplicadas a partir das 17h10. Log listou 30 funções publicadas. [Publicação Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49156652328/job/151215698168) |
| Site seguinte | Execução `49158759295`, job `151222429620` | Endereço [3f653efc.workeasy-53t.pages.dev](https://3f653efc.workeasy-53t.pages.dev). [Publicação web](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49158759295/job/151222429620) |

`0736b726` e `3f653efc` são os identificadores curtos presentes nas URLs de publicação. O identificador completo do deployment da Cloudflare e a permanência do deployment anterior devem ser conferidos no provedor antes de executar o rollback.

## Compatibilidade com o banco atual

A leitura agregada de produção às 22h37 de São Paulo encontrou 220 migrações, terminando em `20261213130100`. A listagem de funções encontrou 30 funções ativas. A `ride-geocode` estava na versão 1. A comparação entre os dois SHAs mostra que os arquivos das 29 funções anteriores foram preservados. Os arquivos novos em `_shared` pertencem ao geocodificador e aos seus provedores.

| Mudança | Efeito relevante à recuperação |
|---|---|
| `20261213130000_ride_external_direct.sql` | Acrescenta RPCs de entrada direta e geocodificação. Mantém as assinaturas públicas de `ride_dashboard()` e `ride_admin_external_apps()` e acrescenta campos JSON. |
| Handoffs sem rota | Torna três referências anuláveis e acrescenta verificações de coerência. Os handoffs antigos com rota continuam representáveis. |
| `20261213130100_ride_external_owner_act.sql` | Registra o ato do dono e habilita a lista de outros aplicativos no ambiente `live`, com validade até 13/12/2027. A reversão de código preserva esse estado no banco. |
| `ride-geocode` | Surgiu depois do SHA de recuperação. O workflow de reversão republica as funções existentes no SHA escolhido e mantém a função adicional no projeto. |
| Segredos e configurações | Permanecem no estado hospedado. A reversão de funções não restaura chaves, configurações de Auth, agendamentos ou dados. |

A inspeção do código indica manutenção dos contratos anteriores. Falta executar o teste de compatibilidade da revisão antiga contra uma cópia isolada do esquema atual para confirmar todos os fluxos. Evite reverter as duas migrações manualmente ou apagar registros para simular o estado anterior.

## Procedimento de contenção e reversão de código

### 1. Identificar o componente afetado

Registre sintoma, horário, revisão que está sendo servida, função ou rota com erro e motivo da intervenção. Use o [marcador público de revisão](https://workeasy.ia.br/.well-known/workeasy-release.json), logs sem dados pessoais e o histórico de publicação.

Para incidente restrito à lista de aplicativos externos, a contenção disponível está em `/admin/corridas/liberacao`, seção **Outros aplicativos**, ação **Desligar a lista**. Essa alteração de estado deve ser registrada com o motivo operacional. O geocodificador também aceita uso pela rede própria quando módulo e cotações estão habilitados. Por isso, confira os dois caminhos de autorização se o incidente envolver a busca de endereços.

Não suspenda indiscriminadamente o recebimento de eventos de pagamento. O item 7 de `apps/web/docs/RUNBOOKS.md` descreve a contenção durante recuperação de dados.

### 2. Reverter o site quando necessário

No projeto Cloudflare Pages `workeasy-53t`, localize a publicação de produção com o SHA `571e068c94a473c81d649badae76d0df54ca830b` e a URL `0736b726.workeasy-53t.pages.dev`. Confira que o deployment foi bem-sucedido e permanece disponível. Use a operação **Rollback to this deployment** somente para essa publicação conferida.

O procedimento oficial da Cloudflare permite reverter para uma publicação anterior de produção bem-sucedida e preservada. Publicações apagadas e previews ficam fora dos destinos elegíveis. [Documentação de rollback do Pages](https://developers.cloudflare.com/pages/configuration/rollbacks/)

Após a ação, confira o marcador de revisão no domínio canônico e execute os testes públicos de revisão, cabeçalhos, PWA e rotas. Um rollback direto no Pages pode divergir da revisão esperada pelo monitor baseado no histórico de publicações do GitHub. Registre a reversão e confira o critério do monitor antes de interpretar uma divergência como incidente novo. Preserve a verificação de revisão.

### 3. Reverter as funções quando necessário

Use o workflow `.github/workflows/deploy-supabase.yml` a partir de `main`. O arquivo de workflow continua vindo de `main`, e o campo `ref` escolhe o código das funções. A configuração conferida usa Supabase CLI `3.5.0`.

| Campo | Ensaio | Publicação efetiva |
|---|---|---|
| Branch do workflow | `main` | `main` |
| `ref` | `571e068c94a473c81d649badae76d0df54ca830b` | Mesmo SHA |
| `deploy_functions` | `true` | `true` |
| `dry_run` | `true` | `false` |
| `auth_templates_only` | `false` | `false` |
| `site_origin_only` | `false` | `false` |
| `configure_ride_cron` | `false` | `false` |
| `configure_dispatch_cron` | `false` | `false` |
| `configure_email` | `false` | `false` |

Siga a proteção já configurada para o ambiente `production`. No resumo do ensaio, confira SHA, modo de reversão, aviso de migrações posteriores e lista das 29 funções. A execução com `dry_run=true` não publica funções nem aplica migrações ou catálogo. A execução efetiva com `ref` preenchido republica apenas as funções do SHA selecionado.

A `ride-geocode` continuará no projeto. Sua exclusão é uma alteração separada, com impacto próprio, e não faz parte automática deste procedimento. Os controles de autorização do banco continuam valendo.

Concluída a intervenção, confirme a lista publicada, as flags de verificação de JWT, o comportamento da função afetada e as checagens operacionais somente leitura. Registre ID da execução, horário, SHA, resultado e limitações. Para atualizar novamente, use o processo de publicação normal depois de validar a correção.

## Estado de backup e recuperação de dados

| Item | Evidência observada em 13/12/2026 | Limite |
|---|---|---|
| Plano Supabase | Organização `jypmgbqjmnxqhtuhzwxo` retornou `free`, `tier_free` | A consulta de plano não enumera snapshots nem comprova a existência de cópia manual. |
| Objetos armazenados | Dois buckets e três registros em `storage.objects`, contados às 22h37 | Foram lidos apenas contadores. Disponibilidade e integridade dos binários não foram verificadas. |
| Agendamento de backup | Zero jobs ativos cujo nome contenha `backup`, `restore`, `dump` ou `snapshot` | A busca por nomes não exclui um processo externo ou com outro nome. |
| Cópia de produção recuperável | Nenhum identificador, horário de recuperação, checksum ou destino recuperado foi localizado nas evidências consultadas | O conector disponível não lista backups do provedor. Nenhum dump foi criado ou baixado nesta conferência. |
| Auth e perfis sintéticos | CI da revisão `6bfbcdd`, execução `49154544093`, job `151208905865`, registrou restauração em banco descartável às 16h40 | Ensaio parcial com contas fictícias. [Job de banco](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49154544093/job/151208905865) |
| Storage sintético | Job `151208905875` da mesma CI recuperou o arquivo do ponto da cópia com SHA-256 e tipo originais | Objeto fictício em stack descartável. [Ensaio ponta a ponta](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49154544093/job/151208905875) |
| Reconciliação sintética | O mesmo job verificou evento financeiro sem cobrança local no ponto de recuperação, mantendo-o pendente para conciliação | A verificação usa provedor simulado. |
| Decisão operacional existente | `DD144` mantém Free até o primeiro cliente real e prevê Pro antes da primeira cobrança, com ensaio de restauro em novo projeto | A mudança de plano é uma decisão de gasto do dono. Não foi realizada. [Decisão vigente](https://github.com/drguilhermecapel/Work-Easy/blob/6bfbcdd7b27b0abc58a5b6ab3df2e8e76b312066/apps/web/docs/DECISOES.md) |

O cartão [GUI-118](https://linear.app/guilherme-capel/issue/GUI-118/verificar-monitoramento-e-restauracao-de-producao) estava em **Done**, mas sua descrição e os comentários preservam a pendência de recuperação hospedada. A classificação no Linear precisa ser interpretada junto das evidências de cada frente.

A documentação atual do Supabase inclui backups diários para Pro, Team e Enterprise e orienta exportação periódica externa para projetos Free. No Pro, a retenção diária informada é de sete dias. Backups de banco cobrem metadados dos objetos do Storage. A recuperação dos arquivos exige uma cópia dos binários. [Documentação de backups do Supabase](https://supabase.com/docs/guides/platform/backups)

Para comprovar recuperação de produção, registre a identificação e a data da cópia, o período coberto, a custódia restrita, o alvo isolado e o resultado do restauro. Verifique migrações, Auth e perfis, permissões, binários do Storage, agendadores, segredos do projeto e conciliação dos efeitos externos. Os materiais do repositório devem conter somente o registro da verificação e metadados necessários. A decisão DD144 mantém os dados pessoais fora dos artefatos do GitHub.

Caso o objetivo seja recuperar o banco para antes da publicação de `6bfbcdd`, o ponto escolhido precisa preceder **13/12/2026 às 17h10min34s de São Paulo**, início registrado da migração `20261213130000`. Uma cópia criada depois desse momento só preserva o estado posterior disponível.

## Alternativa disponível sem infraestrutura nova ou dados reais

A reconstrução do esquema versionado já tem evidência na CI existente. O job `151208905865` aplicou as **220 migrações** em banco descartável, terminou em `20261213130100` e aprovou **8.539 verificações pgTAP em 170 arquivos**. Em seguida, `scripts/test-auth-profile-restore.mjs` validou a recuperação de Auth e perfis fictícios. O job `151208905875` aprovou **92 de 92 verificações ponta a ponta**, incluindo o arquivo sintético de Storage e a conciliação simulada.

| Parte da recuperação | Estado comprovado | Próxima evidência necessária |
|---|---|---|
| Esquema versionado | Reconstruído e testado a partir das 220 migrações do SHA `6bfbcdd`. | Para afirmar equivalência integral com produção, comparar o esquema efetivo e investigar alterações manuais. Contagem e última versão iguais não eliminam a possibilidade de divergência. |
| Mecanismo de restauração de Auth, perfis e arquivo | Exercitado com dados fictícios, em ambiente descartável. | Para validar dados reais, identificar a cópia correspondente e executar uma restauração autorizada em destino isolado. |
| Dados e binários de produção | Cópia recuperável e restauro hospedado sem confirmação. | Acesso ao inventário de backups ou registro verificável de cópia externa, com escopo, data, integridade e custódia. |

É possível repetir os testes sintéticos numa instalação local já disponível com Docker e as dependências versionadas do repositório. A repetição não exige criar projeto Supabase, conta ou assinatura. Os comandos já usados pela CI incluem `supabase test db`, `node scripts/test-auth-profile-restore.mjs` e `npm run test:e2e-functions`, dentro de `apps/web`, seguindo a preparação da stack do workflow. Novas execuções no GitHub continuam sujeitas à cota de Actions existente.

A conferência dos metadados permanece útil enquanto o painel de backups exige autenticação. A ferramenta de reativação de projeto pausado tem outra finalidade operacional e não foi usada como procedimento de restauração de backup.

Esse caminho preserva código e capacidade de reconstrução do esquema. O aceite de recuperação dos dados hospedados permanece pendente de evidência própria. Nenhum novo serviço, gasto, exportação de dados pessoais ou restauração de produção foi realizado.

## Pendências delimitadas

- Confirmar no provedor a disponibilidade atual e o identificador completo do deployment Pages anterior antes de uma reversão real.
- Ensaiar a compatibilidade do código anterior com o esquema atual em ambiente isolado, se uma reversão for necessária.
- Localizar ou produzir, no destino restrito autorizado, uma cópia recuperável e demonstrar a restauração hospedada conforme a decisão DD144.
- Registrar os resultados de recuperação de forma separada do estado geral do cartão GUI-118.

Esta revisão entrega referências verificadas e procedimento operacional. A execução de rollback, a restauração hospedada e a contratação de plano permanecem sem execução nesta conferência.
