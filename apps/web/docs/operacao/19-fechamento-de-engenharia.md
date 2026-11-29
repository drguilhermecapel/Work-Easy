# O19 · Entrega de engenharia da revisão de 29/11/2026

Esta revisão reúne a implementação e a validação das correções identificadas na auditoria de O17, além da ampliação do console operacional. A entrega é acompanhada pela [PR #74](https://github.com/drguilhermecapel/Work-Easy/pull/74). O inventário continua com **47 critérios**, distribuídos nas mesmas seis etapas. A existência de uma implementação ou de um teste automatizado não altera, por si só, o aceite integral de um critério, a homologação local ou a autorização comercial do turno.

## Entregas e provas

| Jornada ou controle | Comportamento entregue | Prova versionada |
|---|---|---|
| PAR-501 · Pedido para outra pessoa | O destinatário com e-mail confirmado confere os pontos medidos antes de aceitar. O servidor copia a medição ainda válida para sua conta, preserva classe e assistência, recalcula a cotação e respeita o teto do pagador. O pagador não ganha acesso à nova rota. | `211a_delegated_measured_routes.test.sql`, testes de `RiderInvite` e `parties-wiring`. |
| PAR-606 · Motorista por hora e entre municípios | As telas escolhem uma rota medida e permitem preparar outra; o identificador da rota vai à função de cotação existente. A viagem intermunicipal exige correspondência entre rota e áreas do corredor. A seleção é revalidada ao cotar e o servidor conserva a exigência de medição fora do ensaio. | `hora-intermunicipal.test.tsx`, contrato de acessibilidade e testes de blocos/corredores no banco. |
| PAR-604 · Agenda de van | A partida reserva o intervalo do motorista e rejeita sobreposição com outras vans, corridas, atendimentos e plantões de cuidado. As regras valem nos dois sentidos. Mudanças de duração não reescrevem compromissos já assumidos. | `211b_modality_operational_completion.test.sql`, concorrência em `test-ride-mode-races.mjs`. |
| PAR-604 · Referência do voo | O campo já existia na tela de reserva. A documentação foi corrigida e a edição e remoção ganharam regressão. | `reserva-shuttle.test.tsx`. |
| PAR-605/607/608/609 · Dados da própria conta | O download inclui compartilhada, transporte por operador, locação e viagem autônoma com projeção por titular. A exclusão remove os dados finalizados e conserva temporariamente as obrigações abertas; o expurgo termina após a conciliação. A repetição de eventos continua reconhecida após a retirada de texto pessoal. | `211c_mobility_privacy_completion.test.sql`. |
| Revisão operacional da exclusão | A fila do plantão mostra modalidade, referência opaca e estado da obrigação. O plantonista assume o caso e confere a conciliação; o encerramento genérico é recusado e o expurgo só termina quando a obrigação permite. | `211f_mobility_erasure_operations.test.sql` e `ride-support.test.tsx`. |
| Cadastros de viagens compartilhadas e transporte público | A operação cria e edita políticas, corredores e partidas, operadores, linhas e paradas ordenadas, acessibilidade, conexões, interrupções e inventário por área. Os formulários usam as funções administrativas existentes e as regras de autorização do servidor. | `mode-registry-completion.test.tsx`, `registry-taxi-grade-admin.test.tsx` e testes de transporte no banco. |
| Identidade de parada e conexão | Uma parada conectada não pode trocar de identidade ou posição e herdar uma caminhada conferida para outro lugar. A operação remove explicitamente a conexão, com confirmação e auditoria, antes de revisar a parada e cadastrar a nova ligação. | `211h_transit_connection_identity.test.sql` e regressões dos cadastros. |
| Locadoras e parceiros autônomos | O console mantém locadoras e ofertas, parceiros e zonas autorizadas. Registros encaminhados pela fila abrem o contrato ou a viagem correspondente. A simulação de eventos de veículo autônomo só é apresentada no ambiente de ensaio. | `mode-registry-completion.test.tsx`, testes de locação/autônomo e autorização no banco. |
| Precisão e continuidade dos cadastros | Editar outro campo preserva o instante original de validade. A habilitação própria da zona autônoma é independente da disponibilidade do parceiro. A consulta administrativa por referência encontra obrigações antigas fora das listas recentes, com a mesma autorização e isolamento de ambiente. | `211i_mobility_admin_reference_reads.test.sql` e regressões de validade/cadastros. |
| Exclusão em paralelo com convite ou agenda | Os perfis do pagador e passageiro são travados antes de aceitar um convite. Alterações de agenda recusam a tentativa concorrente que exigiria uma ordem inversa de locks, mantendo a possibilidade de reconciliar e excluir a conta. | Migração `20261129163751_ride_actor_serialization.sql` e testes de concorrência de contas e modalidades. |
| Autorização administrativa | Além da associação administrativa, o perfil precisa continuar ativo. Um JWT antigo e uma associação restaurada não devolvem acesso a um perfil excluído. | `211d_active_administrator.test.sql`. |
| Publicação de mobilidade | O workflow aplica migrações e seleciona explicitamente o ambiente real sem ativar cotação, despacho ou monetização. Recusa converter uma implantação com ensaio em uso. | `211e_production_mobility_deployment.test.sql` e `deploy-workflow.test.ts`. |

A agenda de van protege o intervalo publicado da partida. A estimativa de deslocamento entre a van e outro compromisso ainda exige a definição operacional das rotas de aproximação; a liberação de um corredor precisa conferir essa condição.

## Validação reproduzível

A [primeira revisão integrada](https://github.com/drguilhermecapel/Work-Easy/commit/b270cd56a264617b3e9d813ca1ad0a820acefcc1) passou no [CI 46284932220](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46284932220): 4.621 testes da aplicação, 7.721 asserções pgTAP em 147 arquivos, concorrência de pagamentos/contas/modalidades, integração com a stack real de testes, tipos do banco, Edge Functions, lint, compilação e limite de tamanho. Dois testes da aplicação estavam explicitamente ignorados nessa suíte; não foram contados como aprovados. Esse resultado é do SHA indicado, anterior aos complementos de concorrência e operação desta PR.

O resultado final deve ser lido nos checks do último SHA da PR #74. A publicação usa os workflows existentes de [Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/workflows/deploy-supabase.yml) e [site](https://github.com/drguilhermecapel/Work-Easy/actions/workflows/deploy-web.yml), com o modo de ensaio desligado para uma publicação efetiva. Um workflow concluído em `dry_run` não conta como implantação.

### Tamanho do build com o backend configurado

A conferência após a PR #74 reproduziu o build com URL e chave publicável fictícias do Supabase, sem credenciais reais. Com a mesma configuração, a base `5632d0d` já media **628,9 kB gzip** na categoria `total`, acima do teto de 600; `29dbb21` mediu **649,8 kB**, um aumento de **20,9 kB**. O build sem essas variáveis elimina código do cliente e não substitui essa medição. A carga inicial passou de 182,2 para 182,3 kB e permaneceu dentro de 190; a maior página em `29dbb21` mediu 11,6 kB, dentro de 15.

A lista explícita de mobilidade não incluía 40 chunks de modalidades, cadastros, ativação e trajetos, que juntos mediram **87,5 kB**. Sua atribuição ao grupo existente muda `mobility` de 170,9 para **258,4 kB**, com teto de **300 kB** — cerca de 16% de folga — e `total` para **562,3 kB**, conservando o teto de **600 kB**. Os demais limites permanecem iguais. Nomes genéricos como `labels` e `ui` continuam em `total` para não excluir código de outras áreas. O script apresenta também `allScripts`, com todos os scripts, e os testes verificam que uma importação na carga inicial continua cobrada nessa carga e em `total`.

Essa mudança corrige a classificação do orçamento; não reduz bytes do build. O carregamento dinâmico adia a execução das telas, mas o service worker inclui o JavaScript emitido no precache, exceto os arquivos de mapa expressamente excluídos. Portanto, a classificação separada não significa que esses arquivos só sejam baixados quando alguém abre cada tela. As medidas podem variar ligeiramente com os valores públicos injetados no build; a publicação deve passar novamente por `npm run check:size`.

## O que ainda condiciona o encerramento integral de O17

| Dependência | Evidência necessária | Efeito sobre a entrega |
|---|---|---|
| Credenciamento, seguro e contratos | Atos A1–A3 de O18, documentos reais e vigentes para o corredor. | Mantém a operação comercial bloqueada até aprovação. |
| Mapas, meios de pagamento e parceiros | Licença e credenciais próprias, homologação de Pix/split/estorno e integração do operador de cada modalidade. | Testes e cadastros locais não representam homologação externa. |
| Frotas e faturamento corporativo | Contrato, beneficiário e arranjo de liquidação definidos pelo financeiro e PSP. | O beneficiário da frota é registrado, mas o split existente usa a carteira do motorista. A fatura corporativa é demonstrativo; integração de cobrança/liquidação depende do contrato. |
| Android e iPhone físicos | Evidência por aparelho, versão, GPS, notificações, tela bloqueada e retomada. | Build e testes web não encerram esses critérios de aceite. |
| Plantão, orçamento e primeiro turno | Pessoas nomeadas, canais testados, teto de gasto e ato de liberação; depois, primeira corrida e conciliação reais. | A publicação técnica não cria escala, despesa autorizada ou viagem real. |
| Placar por praça | Registro de aceite integral, provas locais, denominador e ato de disponibilidade para cada recorte. | Nenhum teste é lançado como aprovação de terceiro nem como abertura comercial. |

O orçamento externo continua sem nova autorização nesta entrega. O procedimento e os responsáveis pelos atos estão em [O18 · Pacote de ativação](18-pacote-de-ativacao.md). O placar formal deve conservar os valores efetivamente registrados e indicar separadamente a implantação do código e a disponibilidade ao público.

## Conferência após publicar

1. Conferir SHA e resultado dos workflows de banco e site.
2. Ler a lista de migrações, o ambiente da implantação e as chaves de liberação; a seleção de `live` identifica o banco de produção, sem autorizar novas viagens.
3. Repetir a inspeção de autorização e RLS descrita na [auditoria de permissões](../arquitetura/auditoria-de-permissoes-20261129.md).
4. Abrir as páginas públicas, verificar carregamento e os fluxos que continuam disponíveis antes da ativação.
5. Arquivar os resultados observados e manter os atos externos pendentes com seus responsáveis.
