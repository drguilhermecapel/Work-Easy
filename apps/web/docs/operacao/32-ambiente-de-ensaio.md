# Ambiente de ensaio (O32, plano EN-01)

O ensaio é uma cópia do sistema com dados de teste, num segundo projeto Supabase, onde as telas
novas e a corrida são provadas antes da produção. Este roteiro diz o que só o dono faz e o que o
workflow `.github/workflows/ensaio.yml` faz sozinho. Decisão: DD155.

## 1. O que o dono faz uma vez (cerca de 1 hora)

| # | Ato | Onde | Observação |
|---|---|---|---|
| 1 | Dizer "sim" à reconstrução | Conversa ou PR | A reconstrução apaga o banco do ensaio (hoje sem contas) |
| 2 | Criar o ambiente `ensaio` | GitHub, Settings, Environments | Em "Deployment branches", só `main`. Em "Required reviewers", você mesmo |
| 3 | Criar um token de acesso do Supabase só para o projeto de ensaio | Supabase, Account, Access Tokens | Se o painel não permitir restringir a um projeto, crie o projeto de ensaio numa organização separada (também mantém o plano gratuito, seção 8 do plano) |
| 4 | Conta gratuita de envio de e-mail para o ensaio (Resend) | resend.com | Verifique um subdomínio só do ensaio (por exemplo `ensaio.` do domínio do Work Easy), com os registros no Cloudflare. Sem domínio verificado, o código só chega ao seu próprio e-mail |
| 5 | Gravar variáveis e segredos no ambiente `ensaio` | GitHub, ambiente `ensaio` | Tabela da seção 2 |
| 6 | Contas gratuitas do roteador (openrouteservice) e da busca de endereços (Geoapify) | openrouteservice.org, geoapify.com | Sem elas a medição do trajeto fica assistida (plano EN-02) |
| 7 | (Opcional) Conta Asaas Sandbox | sandbox.asaas.com | Só para pagar serviços no ensaio; a corrida não cobra no ensaio. Passo a passo em `33-asaas-sandbox.md` |

## 2. Variáveis e segredos do ambiente `ensaio`

Nunca copie um segredo de produção para cá. O workflow recusa o projeto de produção antes de
qualquer passo.

| Nome | Tipo | Conteúdo |
|---|---|---|
| `SUPABASE_PROJECT_ID` | variável | Código do projeto de ensaio (20 letras, na URL do painel) |
| `SUPABASE_ACCESS_TOKEN` | segredo | Token do item 3 |
| `SUPABASE_DB_PASSWORD` | segredo, opcional | Senha do banco de ensaio |
| `ENSAIO_SITE_URL` | variável | Endereço `https://` da prévia (pacote FD-02). Até ela existir, use o endereço de desenvolvimento que for usar |
| `ENSAIO_EMAIL_FROM` | variável | Remetente verificado no item 4 |
| `ENSAIO_RESEND_API_KEY` | segredo | Chave da conta do item 4 |
| `ENSAIO_ORS_API_KEY` | segredo, opcional | Chave do roteador (item 6). A reserva continua sendo o OSRM, se `OSRM_URL` existir |
| `ENSAIO_GEOAPIFY_API_KEY` | segredo, opcional | Chave da busca de endereços (item 6) |
| `ENSAIO_EMAILS` | segredo | Uma conta por linha, `papel:email`. Papéis: `admin` (2, obrigatórios: plantão e quatro olhos), `motorista` (2), `passageiro` (2), `leigo` (participantes de uma rodada) |

Exemplo de `ENSAIO_EMAILS` (com seus e-mails de teste no lugar):

```
admin:primeiro-admin@exemplo
admin:segundo-admin@exemplo
motorista:motorista-1@exemplo
motorista:motorista-2@exemplo
passageiro:passageiro-1@exemplo
passageiro:passageiro-2@exemplo
```

## 3. O que o workflow faz

GitHub, Actions, "Ensaio", Run workflow, a partir de `main`. Cada execução pede a sua aprovação
(ambiente `ensaio`).

| Ação | O que acontece | Quando usar |
|---|---|---|
| `conferir` (padrão) | Lista as migrações pendentes e o que mudaria no login e nas contas. Nada é alterado | Antes de qualquer outra |
| `reconstruir` (com a frase `APAGAR O ENSAIO`) | Apaga o banco do ensaio, aplica todas as migrações de `main`, o catálogo, a marca de ensaio, `APP_ENV=staging` (serviços pagam pelo Asaas Sandbox) e todas as funções; depois faz `contas` e `janela` | Uma vez agora; de novo só se o ensaio se perder |
| `contas` | Fecha o cadastro público, aponta o login para a prévia, usa o remetente do ensaio, cria ou libera as contas da lista e bloqueia qualquer outra | Antes de cada rodada com leigos (acrescente as linhas `leigo:`) e depois (retire-as) |
| `janela` | Abre ou estende por 30 dias a rede de corridas do ensaio (seção 4) | A cada 30 dias, ou depois de `reconstruir` |

O resumo de cada execução mostra só contagens, nunca e-mails.

## 4. O que a janela liga (roteiro `supabase/ops/ensaio-janela.sql`)

Modo real fechado, depois: rede ligada para cotar e despachar, **sem cobrança**; Vila Mariana,
Saúde e Moema autorizadas por 30 dias, com um retângulo aproximado de cada uma para reconhecer
o aparelho (DM-02); matriz de minutos entre os três distritos (até o roteador
de EN-02); tarifa de teste (R$ 5 + R$ 2 por km + R$ 0,40 por minuto, mínimo R$ 12) se ainda não
houver; políticas de recibo e de dossiê de teste; piloto com teto; plantão com as 2 contas
`admin` e canal de suporte pelo e-mail da primeira; localização do aparelho, valor e destino na oferta e carro no mapa desde o aceite (DM-06) ligados; medição de
passos (FD-01) ligada. O roteiro aborta num banco sem a marca de ensaio e é seguro rodar de novo.
Ele é testado no CI contra um banco descartável com todas as migrações
(`scripts/test-ensaio-janela.mjs`).

Não faz: aprovar motoristas (cada motorista envia o dossiê no app e um `admin` aprova em `/admin`,
como em produção) e ligar a cobrança da corrida (o modo real só cobra pelo Asaas de produção; Pix,
gorjeta, disputas e carga são provados na pilha local, seção 9 do plano).

## 5. Prova de aceite de EN-01

1. `reconstruir` termina verde e `conferir` diz "nenhuma migração pendente".
2. Os 2 motoristas entram, enviam o dossiê com fotos de amostra e um `admin` aprova.
3. Com 2 aparelhos e o navegador do plantão, na tela de hoje de `/corridas`: um passageiro cota,
   confirma; o motorista recebe, aceita, chega, digita o código, inicia e termina; o passageiro
   avalia. Anotar cada estado e o horário em `docs/operacao/evidencias/AAAA-MM-DD-ensaio-corrida.md`,
   sem e-mail nem nome.
4. Uma pessoa de fora da equipe, com a linha `leigo:` na lista, abre a prévia, recebe o código por
   e-mail e entra.

## 6. A conferir na primeira execução

- Se a confirmação da corrida exige a cobrança ligada mesmo no ensaio (o teste 149 do banco liga a
  cobrança). Se exigir, a corrida do item 5.3 para em "confirmar" e a decisão volta ao dono:
  ligar a cobrança no ensaio com o Asaas Sandbox exige mudar a regra do modo real (pacote novo).
- Se o projeto de ensaio no plano gratuito pausa por 7 dias sem uso: o toque diário vem em LO-04.
- O despacho por agendador precisa da credencial dos agendadores no ensaio; o roteiro do doc 18,
  item do agendador, vale aqui com o projeto de ensaio.

## 7. Prova do motorista no Android (DM-02)

**Antes.** `reconstruir` ou `janela` já feitos, a prévia no ar e um motorista de teste aprovado. Um Android de entrada, com a bateria cheia.

**Avisos com a tela bloqueada (opcional, R$ 0).** Crie um projeto gratuito no Firebase, registre o aplicativo Android `br.com.workeasy` e baixe `google-services.json`. Cole o conteúdo no segredo `PREVIEW_GOOGLE_SERVICES_JSON` do ambiente `preview` do GitHub. O envio também precisa da credencial do Firebase nas funções do ensaio e do sinal de aviso ligado em "O que está ligado".

**Instalar.** GitHub, Actions, "Aplicativo Android de ensaio (APK)", Run workflow. Ao terminar, abra a execução, baixe `workeasy-ensaio-apk` e instale no aparelho. Cada APK novo pede para desinstalar o anterior.

| # | Teste | Como fazer | Passa se |
|---|---|---|---|
| 1 | Entrar | Tocar em Ficar online, ler e aceitar | Online em até 2 s na segunda vez, em 4G, sem formulário de turno |
| 2 | Tela bloqueada | Online, bloquear a tela e andar 10 min | Contato com intervalo mediano de até 15 s |
| 3 | Parado | Online, tela bloqueada, celular parado 10 min | Continua online, com contato recente |
| 4 | Outro aplicativo | Abrir o navegador do carro por 10 min | Contato continua |
| 5 | Sem internet | Modo avião por 1 min e por 5 min | Volta a ficar online sozinho nos dois casos |
| 6 | Fechar à força | Fechar o aplicativo na lista de recentes | Offline em até 3 min e meio (180 s mais a varredura) |
| 7 | Bateria | Online por 2 h, tela bloqueada | Anotar o gasto; a meta sai desta medida |
| 8 | Aviso | Com Firebase: tela bloqueada, passageiro pede; 20 vezes | O aviso toca, abre a oferta com a contagem certa, e a medida abaixo fica em até 3 s na metade e 6 s em 9 de 10 |
| 9 | Aplicativo fechado | Fechar na lista de recentes logo após ficar online e pedir em até 1 min | O toque no aviso abre a oferta |
| 10 | Oferta com o aplicativo aberto | Em outra tela do aplicativo, passageiro pede | A oferta toma a tela, toca e vibra até a resposta |
| 11 | Sem permissão | Negar os avisos do Work Easy e repetir o 10 | A oferta aparece em até 12 s |
| 12 | Cancelar e mudar | Durante a corrida, o passageiro cancela; em outra, muda o destino | O aviso chega nos dois casos e abre a corrida |

**Medida das ofertas** (SQL Editor do ensaio; conta do toque no aviso ou da tela, não da chegada do aviso ao aparelho):

```sql
select v.via, count(*) as ofertas,
  percentile_cont(0.5) within group (order by extract(epoch from v.seen_at - v.offered_at)) as metade_s,
  percentile_cont(0.9) within group (order by extract(epoch from v.seen_at - v.offered_at)) as nove_em_dez_s
from private.ride_offer_views v group by v.via;
```

**Canal da corrida (DM-06).** Com uma corrida em andamento e o motorista se movendo, pegue o código do trecho e duas
sessões de teste (o passageiro e uma terceira conta) e rode em `apps/web`, com as variáveis do cabeçalho do arquivo:

```bash
node scripts/check-ride-live-channel.mjs
```

Passa se o passageiro entra, a terceira conta é recusada, o canal público está fechado e a metade das posições chega em
até 2 s. Se `public_access_off` vier `false`, desligue "Allow public access" em Realtime, Settings, no projeto.

Anote modelo, versão do Android, versão do aplicativo e horários em `docs/operacao/evidencias/AAAA-MM-DD-motorista-android.md`, sem nome nem trajeto. Alguns fabricantes encerram aplicativos para poupar bateria: se os testes 2 ou 3 falharem, repita com a economia de bateria desligada para o Work Easy e anote os dois resultados.
