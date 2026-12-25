# Alertas e monitor de disponibilidade

O [monitor do GitHub](../../../../.github/workflows/web-monitor.yml) verifica a PWA pública do Work Easy a cada duas horas, no minuto 17 UTC. Ele usa a última publicação web bem-sucedida para conferir a revisão e os cabeçalhos que o domínio está servindo.

| Campo | Valor |
|---|---|
| Verificação | `apps/web/scripts/healthcheck.mjs` (Node 22, sem dependências, só `GET`) |
| Testes | `apps/web/test/ops/healthcheck.test.ts`, contra um servidor HTTP local |
| Endereço | `--url`, ou a variável `VITE_SITE_URL` |
| Resultado | Código de saída 0 (tudo certo), 1 (alguma página falhou), 2 (uso errado) |
| Monitor em produção | `web-monitor.yml`, com execução agendada e manual |

## O que a verificação confere

Para cada página pedida (`/` por padrão):

1. resposta HTTP 200, depois de no máximo 3 redirecionamentos dentro da mesma origem (o Cloudflare Pages redireciona `/servicos` para `/servicos/`);
2. tipo `text/html` e um corpo que parece uma página HTML;
3. os cabeçalhos de segurança iguais aos de `public/_headers`, o arquivo que o Cloudflare serve: `Content-Security-Policy`, `Strict-Transport-Security` (só em https), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy`. O `Cache-Control` não é comparado;
4. resposta dentro do prazo (`--timeout`, 10 segundos por padrão).

Cada falha aparece em uma linha com o motivo, e o processo termina com código 1. Ela não confere o conteúdo do app (login, dados do Supabase) nem o certificado além do que o `fetch` já recusa.

## Como rodar à mão

```bash
cd apps/web
VITE_SITE_URL=https://<domínio-do-site> node scripts/healthcheck.mjs
node scripts/healthcheck.mjs --url https://<domínio-do-site> --paths /,/servicos/
```

Saída com tudo certo:

```
ok     https://<domínio-do-site>/ (HTTP 200)
ok     https://<domínio-do-site>/servicos/ (HTTP 200)
Healthcheck ok: 2 página(s).
```

Se `public/_headers` mudar, o script passa a exigir o valor novo: publique o site antes de rodar (ou rode e espere a falha até a publicação terminar).

## Monitor agendado no GitHub

O monitor procura a última publicação real do site na `main`, feita por "Publicar tudo" (`publicar.yml`) ou por "Publicar site" (`deploy-web.yml`). Ensaio não conta: nele, o passo "Publicar no Cloudflare Pages" fica pulado. Confere o SHA público em `/.well-known/workeasy-release.json` e lê o arquivo `public/_headers` desse mesmo commit. Em seguida verifica oito rotas: `/`, `/servicos/`, `/entrar`, `/pedido`, `/sac`, `/privacidade`, `/termos` e `/excluir-conta`.

O endereço vem de `VITE_SITE_URL` no nível do repositório. O padrão é `https://workeasy.ia.br`. A execução usa o token do próprio GitHub Actions com acesso de leitura para consultar o histórico de publicações. As consultas ao site são públicas.

1. Abra [Actions](https://github.com/drguilhermecapel/Work-Easy/actions/workflows/web-monitor.yml). Use a execução agendada mais recente ou inicie uma execução manual.
2. Leia no resumo o SHA verificado. Para investigar uma diferença, compare o marcador público com a última [publicação web bem-sucedida](https://github.com/drguilhermecapel/Work-Easy/actions/workflows/deploy-web.yml). Uma publicação aguardando aprovação do ambiente explica por que o site ainda serve a revisão anterior.
3. Se a execução falhar, abra o passo de verificação para identificar o marcador, a rota ou o cabeçalho divergente. O workflow repete a consulta até três vezes para acomodar a transição de uma publicação. Verifique o destinatário de alertas e confirme o recebimento antes de contar com aviso fora do GitHub.

Em 03/12/2026, a [execução agendada](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47127512329) passou nas oito rotas. Os domínios `workeasy.ia.br` e `www.workeasy.ia.br` serviram a revisão `57ceed13a73e74faea916e0692227564a3bab4a8`, que coincide com a [publicação web bem-sucedida](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46868077440).

### Verificação a partir do Supabase (fora do GitHub)

Decisão de 13/12/2026 (GUI-118): em vez de contratar um monitor externo, o próprio Supabase verifica o site. A tarefa `workeasy-ops-watch` do `pg_cron` roda `private.ops_watch()` a cada 5 minutos (migração `20261213120000_ops_watch.sql`):

1. Abre `https://workeasy.ia.br/.well-known/workeasy-release.json` pelo `pg_net`, com limite de 10 segundos. A resposta é lida na execução seguinte; uma verificação sem resposta depois de 3 minutos conta como falha.
2. Duas falhas seguidas abrem o alerta `site_down` e enviam um e-mail a cada administrador (`public.admins`) com e-mail confirmado e conta ativa. Enquanto o alerta está aberto, nada é reenviado. A primeira verificação boa fecha o alerta e envia o aviso de volta.
3. Se o app registrar 20 ou mais erros na última hora (`private.client_errors`, ver `docs/arquitetura/observabilidade.md`), os administradores recebem um e-mail. No máximo um a cada 6 horas.
4. Retenção: relatos de erro por 30 dias, verificações por 7 dias e histórico de alertas por 180 dias.

O e-mail usa o modelo `alerta_operacional` (só e-mail, sem WhatsApp) e passa pela fila normal (`public.notifications`) e pela função `notify-dispatch`. Os textos são fixos e não levam dados pessoais. Para o e-mail sair, as funções precisam dos segredos `RESEND_API_KEY` e `EMAIL_FROM`: o workflow **Publicar Supabase** com `configure_email` ligado copia a chave e o remetente que o Auth já usa (`SUPABASE_AUTH_RESEND_KEY` e `SUPABASE_AUTH_EMAIL_FROM`), só se faltarem. Com o ensaio ligado, ele só lista o que falta.

Esta verificação não depende do GitHub, mas depende do próprio Supabase: se o Supabase cair, ela para junto. O monitor do GitHub continua como segunda fonte.

Para conferir o estado, em leitura:

```sql
select requested_at, status_code, ok from private.site_probes order by id desc limit 5;
select kind, opened_at, closed_at from private.ops_alerts order by id desc limit 5;
```

## Alertas automáticos do banco

O banco não avisa ninguém sozinho. O que existe é a rotina diária de leitura (`docs/operacao/12-checagens-diarias.md`): alguém precisa abri-la. Para alerta de verdade, as saídas dependem de conta e decisão do dono, em ordem de esforço:

1. **E-mails do Asaas.** O Asaas avisa por e-mail nas tentativas 5, 10 e 15 de um webhook com falha (`RUNBOOKS`, item 1). Cadastrar no Asaas um e-mail que o dono leia. Sem código.
2. **Alertas do Supabase** (painel, depende do plano) para uso de banco e erros das Edge Functions.
3. **Relato de erros do app** (Sentry): código pronto, ativação depende de conta (`docs/arquitetura/observabilidade.md`).
4. **Agendador próprio no banco**: feito em 13/12/2026 como `private.ops_watch()` (seção anterior). Avisa por e-mail aos administradores quando o site cai e quando o app registra muitos erros. Os avisos não levam dados pessoais.

### Resumo diário (plano LO-04)

`private.ops_daily_digest()` (tarefa `workeasy-ops-daily`, 07h17 de São Paulo) usa o mesmo
`private.alert_admins` e a mesma fila de e-mail. Detalhes em `12-checagens-diarias.md`. Depende das
mesmas 2 chaves do despachante no cofre: sem elas, o e-mail fica na fila (e o próprio resumo
aponta S21).

### Validade perto do fim (plano FD-12)

`private.ops_validity_alerts()` (tarefa `workeasy-ops-validity`, 07h23 de São Paulo) manda um e-mail
quando faltam 30 dias e outro quando faltam 7, uma vez por item e por data. Entram as liberações de
corrida, a lista de outros aplicativos (13/12/2027) e o grupo de teste da IA. O mesmo aviso aparece no
topo de **Hoje** e **Painel**. A chave `ops_validity_alerts_enabled` desliga só o e-mail. Ficam de fora,
de propósito, plantões, contratos de empresa e autorizações de frota: têm tela e prazo próprios.

## O que ainda precisa do dono

| Item | Quem | Observação |
|---|---|---|
| Rodar **Publicar Supabase** para aplicar a migração e, com `configure_email`, os segredos de e-mail | Dono (aprovação do ambiente) | Depois, conferir o primeiro registro em `private.site_probes` |
| Confirmar que o e-mail de administrador recebe os avisos | Dono | Os avisos vão para o e-mail confirmado de cada administrador |
| Cadastrar o e-mail de alerta no Asaas | Dono | `RUNBOOKS`, item 1 |
