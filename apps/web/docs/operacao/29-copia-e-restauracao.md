# Cópia do banco e restauração

> Para o dono, com ajuda técnica na restauração. A cópia tem dados pessoais: fica fora do GitHub e fora deste repositório (DD144, DD154).

## Em resumo

| Pergunta | Resposta |
|---|---|
| Existe cópia automática hoje? | Não. O plano gratuito do Supabase não guarda cópia diária |
| O que fazer até o primeiro cliente pagante? | Uma cópia manual antes de cada publicação que mexe no banco e uma por semana quando houver uso |
| E antes da primeira cobrança real? | Contratar o Supabase Pro (US$ 25 por mês: cópia diária, 7 dias) e refazer o ensaio abaixo em um projeto novo. É portão da Fase 4 |
| A restauração funciona? | Ensaiada em 22/12/2026 com dados inventados: 328 tabelas iguais dos dois lados. Falta repetir em um projeto hospedado |

## O que a cópia leva e o que não leva

| Item | Vai na cópia? | De onde volta |
|---|---|---|
| Contas de acesso, perfis, pedidos, atendimentos, pagamentos, chaves da tela "O que está ligado" | Sim | Arquivo `dados.sql` |
| Estrutura do banco, regras de acesso, tarefas automáticas | Não | Migrações do repositório |
| Fotos e documentos enviados | **Não** | Baixar à parte, no painel do Supabase, em Storage. Sem eles, a pessoa reenvia |
| Cofre do banco (endereço e senha do despachante, chaves das subcontas do Asaas) | **Não** | Botão "Publicar", com as credenciais dos avisos. Chave de subconta: refazer no Asaas |
| Segredos das funções | **Não** | Configurar de novo (`RUNBOOKS`, item 6) |

**Atenção:** `supabase db dump` sem opções grava só a estrutura, **nenhum dado**. Conferido em 22/12/2026 no roteiro que a própria CLI 3.4.0 gera. O comando certo está abaixo.

## Fazer a cópia

Precisa de um computador com Docker e Node, e da conta do Supabase. Não use computador compartilhado.

1. Em `apps/web`, entre na conta e ligue ao projeto de produção:

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link --project-ref <ref-da-producao>
   ```

2. Grave a cópia **fora da pasta do repositório**, em um disco cifrado:

   ```bash
   npx supabase db dump --remote --data-only --use-copy -s public,private,auth -f <pasta-segura>/workeasy-AAAA-MM-DD.sql
   ```

3. Confira que há dados. O número precisa ser maior que zero:

   ```bash
   grep -c "^COPY" <pasta-segura>/workeasy-AAAA-MM-DD.sql
   ```

4. Anote a data e a versão publicada (rodapé do site). Guarde só as 2 últimas cópias e apague as outras: uma conta excluída a pedido continua dentro de uma cópia antiga.

## Restaurar

Sempre em um projeto **novo**. A produção só é trocada depois da conferência, por decisão sua.

1. Crie o projeto novo no Supabase, na mesma região.
2. Aplique as migrações da versão anotada na cópia, ou de uma mais nova:

   ```bash
   npx supabase db push --remote=<ref-do-projeto-novo> --skip-vault
   ```

3. Carregue os dados. `supabase/ops/restaurar-dados.sql` tira as linhas de partida e **para sozinho se o banco já tiver contas**. Tudo entra em uma transação: se algo falhar, nada muda.

   ```bash
   psql "$URL_DO_PROJETO_NOVO" --single-transaction -v ON_ERROR_STOP=1 -f supabase/ops/restaurar-dados.sql -f <pasta-segura>/workeasy-AAAA-MM-DD.sql
   ```

4. Se a cópia tem contas que foram excluídas depois dela, exclua de novo antes de abrir o site.
5. Rode `scripts/ops-daily-checks.sql` no projeto novo. S21 acusa 2 até as credenciais dos avisos serem criadas.
6. Siga o item 7 de `docs/RUNBOOKS.md` para segredos, avisos do Asaas, arquivos e conciliação dos pagamentos.
7. Todas as pessoas entram de novo: o projeto novo tem outra chave de acesso.

## Voltar só as funções

Não precisa de cópia. Em **Publicar Supabase**, preencha `ref` com a versão anterior e marque só as funções. O banco não volta sozinho: migração com erro se corrige com outra migração.

## Ensaio de 22/12/2026

| Passo | Tempo medido | Resultado |
|---|---|---|
| Projeto novo com todas as migrações | 5,1 s | Sem erro |
| Cópia, pelo roteiro que a CLI gera | 0,2 s | 135 kB |
| Carga dos dados | 1,5 s | 328 tabelas com a mesma contagem; valor alterado à mão preservado |
| Tarefas automáticas, regras dos arquivos e gatilho de cadastro | — | 22, 2 e 1, vindos das migrações |
| Checagens diárias | — | Tudo `ok`, menos S21, como esperado |
| Segunda carga no mesmo banco | — | Recusada |

**Limites do ensaio.** Foi em um PostgreSQL 16 local, com poucos dados inventados e partes do Supabase imitadas. Não prova o tempo em um projeto hospedado, a rede, os arquivos nem os segredos. A CI repete a carga em cada mudança, no Supabase local (`scripts/test-auth-profile-restore.mjs`).
