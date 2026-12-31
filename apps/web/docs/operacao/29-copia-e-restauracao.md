# Cópia do banco e restauração

> Para o dono, com ajuda técnica na restauração. A cópia tem dados pessoais: nunca entra neste repositório, que é público. A automática fica criptografada em um repositório privado (DD233); a manual, fora do GitHub (DD154).

## Em resumo

| Pergunta | Resposta |
|---|---|
| Existe cópia automática hoje? | Existe quando o repositório privado abaixo estiver ligado: uma por dia, criptografada, guardada por 14 dias, sem custo. O plano gratuito do Supabase não guarda nenhuma |
| E antes da primeira cobrança real? | Ter pelo menos uma cópia automática conferida e a senha dela guardada em 2 lugares. O Supabase Pro (US$ 25 por mês) deixou de ser condição (DD233) |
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

## Cópia automática e gratuita

As peças estão em `supabase/ops/copia/`. Rodam em um repositório **privado**, só para isso, e não neste: as execuções e os arquivos de um repositório público podem ser vistos por qualquer pessoa.

| Peça | O que faz |
|---|---|
| `criar-acesso.sql` | Cria `workeasy_copia`, acesso só de leitura, e mostra a senha dele. Rodar de novo troca a senha |
| `copiar.sh` | Copia, criptografa (AES-256) antes de gravar, abre de novo e confere. Recusa cópia cortada ou vazia |
| `copia-diaria.yml` | Roda às 3h23, guarda como "release" do repositório privado, apaga as de mais de 14 dias e abre um aviso se falhar. Só apaga depois de guardar uma nova |
| `supabase-ca.crt` | Certificados oficiais do Supabase: sem eles conferirem, a senha não é enviada |

**Ligar (uma vez):**

1. Crie o repositório privado e coloque nele `copiar.sh` e `supabase-ca.crt` na raiz, e `copia-diaria.yml` em `.github/workflows/`.
2. Rode `criar-acesso.sql` no editor SQL do Supabase. Guarde o resultado no segredo `DB_SENHA` do repositório privado (Settings, Secrets and variables, Actions).
3. Invente uma frase com 20 caracteres ou mais e guarde no segredo `SENHA_DA_COPIA`. Anote a mesma frase em um gerenciador de senhas e em papel. **Sem ela, ninguém abre as cópias**, e o GitHub não a mostra de novo.
4. Em Actions, rode "Cópia diária do Work Easy" e confira o resumo.

**Abrir uma cópia:** baixe o arquivo em Releases e rode em um computador. Ele pede a frase:

```bash
gpg -d workeasy-AAAA-MM-DD-HHMM.sql.gz.gpg | gunzip > <pasta-segura>/workeasy-AAAA-MM-DD.sql
```

**Limites:** até 24 horas de dados podem se perder. Fotos e documentos não entram. Quem tiver o acesso à sua conta do GitHub vê os arquivos, mas não abre sem a frase; ligue a verificação em 2 etapas. O repositório não pode virar público: a cópia para sozinha se isso acontecer.

## Fazer a cópia à mão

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

   Não troque este passo por uma restauração completa, com a estrutura e os dados do mesmo arquivo: as ligações entre as tabelas voltam em outra ordem, e a exclusão da conta de quem já teve atendimento para na remoção do login.

3. Carregue os dados. `supabase/ops/restaurar-dados.sql` tira as linhas de partida e **para sozinho se o banco já tiver contas**. Tudo entra em uma transação: se algo falhar, nada muda.

   ```bash
   psql "$URL_DO_PROJETO_NOVO" --single-transaction -v ON_ERROR_STOP=1 -f supabase/ops/restaurar-dados.sql -f <pasta-segura>/workeasy-AAAA-MM-DD.sql
   ```

   Se a cópia é anterior às migrações de 31/12/2026, repita depois da carga duas gravações que elas fazem ao serem aplicadas: o `update public.requests` que cancela os pedidos abertos de contas encerradas (`20261231121001`) e o `insert into private.registry_refusals` (`20261231123001`). Sem elas, o pedido de quem já saiu continua na lista dos profissionais até vencer, e um número de registro já recusado volta à fila de conferência.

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

**Cópia criptografada, 24/12/2026.** Com o acesso só de leitura e o próprio `copiar.sh`, em um banco local com as migrações até `20261224160001`: 354 tabelas copiadas, criptografadas, abertas, restauradas e com a mesma contagem dos dois lados. Escrever com esse acesso foi recusado; senha errada não abre.

**Limites do ensaio.** Foi em um PostgreSQL 16 local, com poucos dados inventados e partes do Supabase imitadas. Não prova o tempo em um projeto hospedado, a rede, os arquivos nem os segredos. A CI repete a carga em cada mudança, no Supabase local (`scripts/test-auth-profile-restore.mjs`).
