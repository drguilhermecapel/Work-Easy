# Revisão das prioridades do WorkEasy

## Escopo e decisões

Trabalho iniciado em 13/12/2026, horário de São Paulo, a pedido do dono para resolver as cinco prioridades identificadas na revisão operacional. A base do código é `6bfbcdd7b27b0abc58a5b6ab3df2e8e76b312066`. A revisão mantém a ativação D17 sem estimativa, o orçamento adicional de R$ 0 e as contas existentes. Nenhuma viagem, cobrança ou mensagem a fornecedor foi realizada.

O código desta revisão precisa ser integrado e publicado para produzir efeito nos usuários. As constatações sobre produção abaixo são identificadas separadamente. Testes físicos, backup real e condições jurídicas externas permanecem sem comprovação completa.

## Situação das cinco prioridades

| Prioridade | Trabalho executado | Evidência ainda necessária |
|---|---|---|
| Photon e três aplicativos | Busca explícita, avisos por destino, referências aproximadas, GPS sem busca reversa automática, proteção contra respostas atrasadas e repetição da 99 sem novo registro. Ensaio real do Photon com parser do produto e dois locais públicos | Execução autenticada na função hospedada e abertura em aparelhos físicos com as versões instaladas |
| Recuperação e rollback | SHA anterior, publicações e monitor identificados. Ensaios existentes de esquema, Auth, perfis e Storage sintéticos documentados | Identificador e disponibilidade de backup real, cópia recuperada em destino isolado e verificação dos dados |
| Security Advisor | Catálogos e permissões confrontados com contratos. Quatorze verificações passaram. Dois avisos npm de ferramentas corrigidos, auditoria do lock com zero avisos | Repetir controles após mudanças e manter testes de autorização por fluxo |
| DNSSEC | Nova verificação Cloudflare e duas consultas públicas de DS | Publicação do DS correto no Registro.br e confirmação posterior de cadeia ativa |
| Compartilhamento de localização | Política pública, avisos e OP-32 alinhados. Bases por finalidade e pendências de fornecedores registradas | Países, retenção, papéis e condições de tratamento dos destinatários, mecanismo aplicável de transferência e definição de prazo da auditoria |

## Photon

O teste ao endpoint público usando a rotina `searchPlaces` do produto retornou sugestões coerentes para Museu de Arte de São Paulo e Tour Eiffel Paris. As respostas ficaram em aproximadamente 5,4 segundos nesta sessão. O limite foi ampliado de cinco para dez segundos, preservando falha controlada e sem repetição automática.

O ensaio usou transporte `curl` por causa da conectividade disponível no ambiente de execução. As tentativas com `fetch` nativo terminaram por timeout mesmo com configuração de proxy. Todas foram preservadas em `evidencias/2026-12-13-prioridades`. Elas não demonstram o comportamento da saída de rede do Deno no Supabase. O teste bem-sucedido exercita o endpoint real e o parser atual, com dados públicos e sem sessão de passageiro.

```bash
node --experimental-transform-types scripts/check-photon-live.mjs --curl
```

O script faz duas consultas públicas, sem credenciais ou posição do aparelho. Deve ser executado de forma pontual. O servidor de demonstração do Photon declara suporte a buscas muito ocasionais e ausência de garantia de disponibilidade.

### Matriz de aparelhos

| Ambiente real | Uber | 99 | inDrive |
|---|---|---|---|
| Android com aplicativo instalado | Pendente | Pendente, inclusive tentativa repetida | Pendente |
| iPhone com aplicativo instalado | Pendente | Pendente, inclusive bloqueio do esquema | Pendente |
| Navegador móvel sem aplicativo | Pendente | Pendente, incluindo site alternativo | Pendente |
| Computador | Montagem e fluxo automatizados | Site sem pontos coberto por teste | Site sem pontos coberto por teste |

O ensaio deve usar locais públicos e terminar antes da confirmação de uma viagem. Registrar aparelho, sistema, navegador, versão do aplicativo, abertura, preenchimento observado e resultado do link alternativo. Uma resposta do registro interno demonstra que a escolha foi gravada. A confirmação do aplicativo aberto e dos campos preenchidos depende da observação no aparelho.

## DNSSEC

A [segunda tentativa do workflow 49163604767](https://github.com/drguilhermecapel/Work-Easy/actions/runs/49163604767/job/151332119815), concluída em 13/12 às 22h38 de São Paulo, executou `check` e retornou `pending`, lista de DS vazia e `parentMatches=false`. O sucesso do job indica que a consulta foi executada. O resultado do DNSSEC permanece pendente.

Às 22h43, os resolvedores públicos da Cloudflare e do Google também retornaram ausência de DS, com resposta DNS válida. Isso não comprova que o domínio esteja com cadeia DNSSEC ativa. A sessão de navegador do Registro.br exige autenticação para inspecionar o cadastro.

| Campo do DS | Valor conferido na Cloudflare |
|---|---|
| Key Tag | 2371 |
| Algoritmo | 13 |
| Tipo do digest | 2 |
| Digest | `6D682BAB27A9779A852296B0F055A65FBEEA1B704971C6D49531B44793CEEEBB` |

O cadastro deve usar esses quatro valores e manter os servidores DNS atuais. Depois, executar o modo `check` e verificar o DS publicado, a correspondência e o estado da zona. A revisão não alterou registros no Registro.br.

## Recuperação e segurança

- [Recuperação e rollback](23-recuperacao-20261213.md) documenta o SHA `571e068c94a473c81d649badae76d0df54ca830b`, as publicações e os limites dos ensaios sintéticos.
- [Revisão do Security Advisor](../arquitetura/security-advisor-20261213.md) descreve os contratos de acesso e os limites da classificação estática. A revisão de 31/12/2026, função por função, está na [auditoria das funções do banco](../arquitetura/auditoria-de-funcoes-20261231.md).
- [Correção das dependências](../arquitetura/dependencias-20261213.md) registra a atualização oficial de Capacitor CLI, tar e minimatch, mantendo as dependências de produção.
- [Revisão de localização](../juridico/12-localizacao-d17-20261213.md) identifica o fluxo, a auditoria remanescente e as evidências faltantes para concluir a avaliação jurídica.

O painel de backups do Supabase exige autenticação nesta sessão. O conector usado para revisar o banco não lista cópias de segurança. Não foi feita restauração sobre produção, exportação de dados de clientes ou mudança de plano. A decisão DD144 sobre orçamento e custódia foi preservada.
