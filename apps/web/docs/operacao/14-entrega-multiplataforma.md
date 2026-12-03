# Entrega multiplataforma do WorkEasy

## Linha de base de 29/11/2026

| Evidência | Resultado |
|---|---|
| CI da `main` | Os quatro jobs passaram na revisão `ba00105`. [Checks do commit](https://github.com/drguilhermecapel/Work-Easy/commit/ba00105076906ca94750726d564585bf8d2d23bd/checks) |
| PWA em produção | A publicação de `ba00105` passou em 29/11. O manifesto público reportou essa revisão no domínio principal e em `www`. OTP em caixas reais, `/pedido` em 4G e a jornada autenticada aguardam aceite próprio. [Publicação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46304673786) |
| Supabase | Em 29/11, o workflow de `ba00105` aplicou migrações e catálogo e publicou as Edge Functions, incluindo `request-assist`, `quote-assist` e `care-summary`. Os passos de publicação passaram e o de ensaio foi pulado. A configuração efetiva dos assistentes, o acesso autenticado e a chamada ao fornecedor real aguardam validação. [Publicação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46304325054) · [Frente de IA](20-roadmap-ia.md) |
| Operação | O concierge de serviços tem prioridade e segue os portões de O01. A primeira corrida depende de O18. O [projeto Work Easy no Linear](https://linear.app/guilherme-capel/project/work-easy-2d28a9e1a492) concentra cartões e dependências. O registro de evidências e o funil no Drive estão vinculados ao projeto. |

## Registro histórico da revisão da rede própria

O [PR #47](https://github.com/drguilhermecapel/Work-Easy/pull/47) passa a incluir localização por trecho e alertas de oferta para motoristas. Consultar os resultados de integração e builds da revisão exata na aba de verificações. Para habilitar o canal móvel, faltam ensaios em aparelhos físicos bloqueados com as credenciais do projeto, retenção/expurgo, aprovação de distribuição e verificação autenticada da configuração final. A pré-release v0.1.1 continua sendo evidência do produto anterior. [Roadmap e portões](16-rede-propria-de-motoristas.md)


O produto usa React/Vite, Capacitor e Tauri em `apps/web`. Os protótipos Expo, Web Prefeitura e FastAPI permanecem em suas pastas.

## Auditoria de 27/11/2026

| Entrega | Evidência disponível e pendência |
|---|---|
| Código e testes | A `main` auditada é `a38d7ce4c415ea735eb4948d987b999d506d28c1`. Os quatro jobs de CI passaram, incluindo integração com a stack local e ensaios de Edge Functions com serviços substitutos. [Commit](https://github.com/drguilhermecapel/Work-Easy/commit/a38d7ce4c415ea735eb4948d987b999d506d28c1) · [CI](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45883671195) |
| Backend de produção | O deploy de 25/11 aplicou migrações e catálogo e implantou 15 funções na revisão `be246506cea810184d4b4e0c5a6526bd1af18a48`. A conferência registrou 109 IDs de migração. Em 26/11 o job de origem executou com `DRY_RUN=false` e confirmou URLs de Auth e CORS de `account-export` e `account-delete` para a origem pública configurada. [Deploy](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45657389421) · [Origem e CORS](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45818178465/job/139903223232) |
| Pré-release web e desktop | A tag `v0.1.1` aponta para a revisão auditada. Os seis arquivos de distribuição tiveram tamanho e SHA-256 conferidos. A PWA instalada a partir do pacote passou por ensaio offline/reconexão e recebeu HTTP 200 em `neighborhoods` e `platform_settings` de produção. O DEB passou por atualização de 0.1.0 a 0.1.1, reabertura e remoção. O AppImage abriu após extração. FUSE, uso autenticado e assinatura dos instaladores Windows/macOS continuam pendentes. [Ensaios dos arquivos publicados](https://github.com/drguilhermecapel/Work-Easy/releases/tag/v0.1.1) |
| Dispositivos móveis | Os ensaios do APK debug em emulador Android e do ZIP de simulador em iPhone e iPad passaram. Distribuição assinada, aparelhos físicos e canais das lojas ainda precisam de validação. [PR com os ensaios](https://github.com/drguilhermecapel/Work-Easy/pull/38) |
| Site e operação | O deploy Pages de 26/11 parou nas verificações da configuração Cloudflare e do remetente de Auth. Infraestrutura precisa configurar o destino Pages e o remetente, publicar a revisão e validar o código recebido numa conta controlada. O registro consultado não comprova o fluxo autenticado em produção nem atendimento com usuário real. [Última tentativa de publicação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45742108646/job/140070017800) |

O roteiro de transporte registra separadamente a decisão de produto, a implementação, a habilitação comercial e o piloto com viagens reais. [Roadmap de mobilidade](15-mobilidade-de-prestadores.md)

## Situação da entrega em 25/11/2026

Registro histórico da base `be246506cea810184d4b4e0c5a6526bd1af18a48`. As verificações posteriores estão na auditoria acima.

| Plataforma | Versão/arquitetura | Pacote disponível | Backend validado | Assinatura/canal | Instalação e testes | Link | Pendência |
|---|---|---|---|---|---|---|---|
| Android | 1.0 (1) · debug | APK debug no Actions | BLOQUEADO no app instalado | Distribuição de produção pendente | BLOQUEADO para APK release e AAB | [APK de desenvolvimento](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45521105565/artifacts/14980381808) | Verificar a identidade no Play, obter a chave de assinatura autorizada e testar APK e AAB no canal interno. |
| iOS/iPadOS | 1.0 (1) · simulador arm64 e x86_64 | App de simulador no Actions | BLOQUEADO em aparelho | TestFlight pendente | PASSOU inspeção do binário e do `Info.plist`. BLOQUEADO em iPhone e iPad. | [App de simulador](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45521105565/artifacts/14980151772) | Confirmar Team ID e provisionamento, exportar IPA assinada e testar em aparelhos pelo TestFlight. |
| Windows | 0.1.0 · x64 | EXE e MSI no Actions | BLOQUEADO no pacote de produção | Authenticode `NotSigned` | PASSOU instalação limpa, abertura e remoção dos dois formatos no Windows Server 2025 x64. A janela apareceu em 275 ms no MSI e 277 ms no EXE. | [Instaladores de verificação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45681999670/artifacts/15055366885) | Assinatura, atualização e ensaio autenticado com o pacote final. |
| macOS | 0.1.0 · arm64 e x86_64 | DMG universal no Actions | BLOQUEADO no pacote de produção | Developer ID e notarização pendentes | PASSOU inspeção das duas arquiteturas no DMG. BLOQUEADO para execução nativa em ambas. | [DMG de verificação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45670330059/artifacts/15048584888) | Assinar, notarizar e testar em Macs Apple Silicon e Intel. |
| Linux | 0.1.0 · amd64 | DEB e AppImage no Actions | BLOQUEADO no pacote de produção | Canal durável pendente | PASSOU instalação e remoção do DEB em Ubuntu 22.04.5 x64. AppImage abriu após extração. FUSE e atualização continuam pendentes. | [Pacotes de verificação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45521105565/artifacts/14981470922) | Gerar o candidato de produção e validar os pacotes finais no ambiente suportado. |
| Web/PWA | Navegador Chromium · viewport de 390 px | Build local | PASSOU catálogo público no Supabase de produção. FALHOU o ensaio de login por código. | Deploy HTTPS pendente | PASSOU diagnóstico de instalabilidade, ativação do service worker e teste local offline/reconexão | [Execução de correção do login](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45670522755) | Aplicar os modelos de e-mail, validar login em conta controlada e confirmar projeto e origem canônica do Pages. |

Os arquivos com hash confirmado abaixo eram os artefatos temporários de verificação disponíveis em 25/11, anteriores à pré-release `v0.1.1`. As execuções usam revisões diferentes.

| Arquivo | Commit | SHA-256 |
|---|---|---|
| APK debug Android | `d0c4502da25ed2a8b4d2c9e1d8d9afd399ee8ea3` | `5a8438ce0b1c12acb770251ad1e3eec62e0abce031ae65c3b621d4d5ec6a3574` |
| ZIP iOS de simulador | `d0c4502da25ed2a8b4d2c9e1d8d9afd399ee8ea3` | `1bf1dbcb09561e30d97fab148fcb99cdfc51b070d1be4d4a7edd8f0320c15363` |
| MSI Windows x64 | `edffc626ba2dad693e4271c6a19f8d58b7806715` | `bac3f520c9046e8401effdf88245a3caa1bf8851230e0d11f8eded74ffa58c3c` |
| EXE Windows x64 | `edffc626ba2dad693e4271c6a19f8d58b7806715` | `e28d4cba45995596cd3c78a595813f49a350fdf98263ffe87fc039204635471a` |
| DMG macOS universal | `dd678714d912fd2d87583b683800a575d9df6fd7` | `41a966e75ef7a6cc972f8fea575f24db7dbf045fa7ff8dc65cc112bcaeb420e1` |

A correção de propostas valida o registro persistido quando a resposta de envio se perde. O ensaio controlado verificou a recuperação da proposta enviada, a rejeição de termos diferentes e o bloqueio de envio offline. O ensaio autenticado em produção continua pendente. [PR #36](https://github.com/drguilhermecapel/Work-Easy/pull/36)

As auditorias npm da aplicação web e do Wrangler retornaram zero alertas. A consulta OSV do `Cargo.lock` encontrou um aviso sobre `glib::VariantStrIter` na dependência transitiva `glib` 0.18.5 do Linux. A correção está em `glib` 0.20.0 e a versão estável do Tauri consultada ainda depende de GTK 0.18. A busca por `VariantStrIter` e `array_iter_str` no código Rust do aplicativo e dos 19 crates travados que dependem direta ou indiretamente de `glib` não encontrou referências. O ensaio com o pacote Linux final continua pendente. OSV também indica ausência de manutenção em `chrono` e `proc-macro-error`. [Aviso de `glib`](https://osv.dev/vulnerability/GHSA-wrw7-89jp-8q8g)

Em 25/11, a segunda tentativa leu a configuração de Auth com o token corrigido e identificou quatro campos divergentes. A API recusou a gravação com HTTP 400. O deploy informa se a configuração remota contém um host SMTP ou habilita um Send Email Hook. [Execução protegida](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45712139182/attempts/2)

Quando o projeto precisa de um remetente, a opção `sync_auth_templates` do deploy web permite usar a chave de envio Resend reservada para Auth. No ambiente protegido `production`, `SUPABASE_AUTH_RESEND_KEY` é um secret e `SUPABASE_AUTH_EMAIL_FROM` é uma variável com o endereço puro do domínio de envio verificado. O job usa TLS, autentica no SMTP e testa o remetente de envelope sem enviar mensagem. Se o projeto já tiver SMTP configurado ou um Send Email Hook ativo, o job preserva essa configuração. A credencial de notificações permanece dedicada ao fluxo de avisos. Após configurar SMTP, o job relê o remetente, aplica os modelos, confere os campos e prossegue com as verificações do Pages. O teste de entrega do código em caixa controlada continua necessário. O modo `auth_templates_only` do workflow Supabase só sincroniza os modelos. Ambos os workflows aceitam `SUPABASE_ACCESS_TOKEN` ou o secret específico `SUPABASE_AUTH_CONFIG_TOKEN`.

## Matriz histórica de partida

| Plataforma | Código e compilação | Pacote e assinatura | Backend no pacote | Instalação e distribuição |
|---|---|---|---|---|
| Android | Capacitor, `br.com.workeasy`, API mínima 24 e alvo 36 | APK debug da CI | Perfil de demonstração | BLOQUEADO para release. Faltam chave do proprietário, versão de loja, domínio e teste do APK e AAB. |
| iOS/iPadOS | Capacitor, `br.com.workeasy`, alvo iOS 15, famílias iPhone e iPad | App de simulador, sem assinatura de distribuição | Perfil de demonstração | BLOQUEADO. Faltam Team ID, provisionamento, aparelhos e acesso ao TestFlight. |
| Windows | Tauri, compilação x64 | EXE e MSI sem assinatura de distribuição | Perfil de demonstração | BLOQUEADO para entrega. Faltam assinatura, teste de instalação e canal durável. |
| macOS | Tauri, compilação arm64 | DMG sem Developer ID/notarização | Perfil de demonstração | BLOQUEADO. Faltam teste nativo arm64 e Intel, assinatura, notarização e canal. |
| Linux | Tauri, compilação amd64 | DEB e AppImage | Perfil de demonstração | BLOQUEADO para entrega. Faltam candidato de produção, ensaio nos sistemas alvo e canal durável. |
| Web/PWA | Vite, manifest e service worker | Bundle da CI | Perfil de demonstração | BLOQUEADO para acesso público. Nenhuma execução do workflow Pages encontrada na inspeção inicial. |

A compilação histórica e os artefatos acima pertencem à execução [45521105565](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45521105565), revisão `d0c4502da25ed2a8b4d2c9e1d8d9afd399ee8ea3`. Expiram em 01/12/2026, entre 21h52 e 22h00 de Brasília. Os hashes da API de artefatos identificam os ZIPs do Actions. A versão inicial do pacote Tauri é 0.1.0.

Windows ARM64 e Linux ARM64 ficam fora da entrega atual. A validação nativa e o suporte operacional exigiriam runners ou dispositivos próprios e demanda confirmada. O pacote macOS universal exige execução nos dois tipos de Mac, mesmo depois de aprovada a inspeção arm64/x86_64 com `lipo`.

## Backend verificado em 25/11/2026

- PASSOU. O Supabase `hlzdgbxygtaklqaoihlq` está ativo em São Paulo. Os 109 IDs de migração e os 15 slugs ativos, incluindo a configuração de verificação JWT de cada função, correspondem ao repositório. Nenhum ambiente remoto de desenvolvimento foi encontrado na conta conectada. A stack local é o destino dos testes de integração.
- PASSOU. A execução [45656602447](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45656602447) executou o dry-run e pulou aplicação. A execução [45657389421](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45657389421) aplicou migrações e catálogo e implantou as 15 funções do commit auditado.
- PASSOU no recorte anônimo. A chave publicável foi aceita pela Data API em `platform_settings`. O endpoint público de Auth anunciou e-mail como provedor habilitado e confirmação de e-mail ativa. A consulta administrativa encontrou RLS habilitada nas tabelas do schema público e um bucket privado. A política efetiva de acesso entre usuários em produção requer testes autenticados. Comissão, custódia e abertura da linha de cuidado estão desabilitadas nas configurações remotas.
- PASSOU no preflight da função `account-export`. As origens configuradas `https://localhost`, `capacitor://localhost`, `tauri://localhost` e `http://tauri.localhost` retornaram HTTP 204 com a origem liberada. A origem `https://tauri.localhost` não foi liberada e o projeto Tauri usa o esquema HTTP padrão do WebView no Windows.
- Em 25/11 estavam pendentes a origem pública, as URLs de Auth e os ensaios autenticados. A sincronização da origem em 26/11 consta na auditoria acima. A entrega de OTP em caixa controlada, a renovação de sessão, a exclusão, o upload e o isolamento entre papéis continuam exigindo ensaio. As integrações Asaas, WhatsApp, e-mail, IA e Sentry exigem configuração e validação específicas.

## Ensaios registrados em 25/11/2026

| Verificação | Resultado | Evidência |
|---|---|---|
| Consulta pública ao backend de produção | PASSOU | O navegador pediu `neighborhoods` e `platform_settings` ao projeto `hlzdgbxygtaklqaoihlq` e recebeu HTTP 200 nas duas chamadas. |
| Build e navegador web local | PASSOU | Chromium, viewport de 390 px, usando preview Vite em loopback e uma origem canônica de teste. Home, tela de login e pedido abriram. Manifest com quatro ícones e modo standalone, service worker ativado e zero erros de instalabilidade no diagnóstico Chromium. Um ensaio registrou DOM pronto em 559 ms e 1,4 s até o verificador detectar a Home. |
| Cabeçalhos, segredo, perfil e tamanho do bundle web | PASSOU | 13.013 arquivos HTML inspecionados. Carga inicial de 173,9 kB gzip para o limite vigente de 190 kB. Sem padrões de segredo identificados. |
| Banco e Edge Functions | PASSOU | pgTAP, integração com a stack Supabase isolada, tipos, Deno e ensaios com substitutos de serviços na CI do PR. Nenhum teste de serviços externos reais. |
| Download histórico Linux | PASSOU | ZIP da execução 45521105565 igual ao digest do Actions. DEB 0.1.0 amd64 SHA-256 `acb875048bab3de484104f8601c05449143286160b736b8648966fb29009788f`. AppImage 0.1.0 x64 SHA-256 `b004b70f0bb4ed924f424c12f6408ac74abc4ffc93958ad709d4cff23ac7ac79`. |
| Login com envio de código, sessão, logout, persistência e papéis em produção | BLOQUEADO | Ainda faltam contas de teste e configuração de domínio e Auth confirmadas. |
| PWA no domínio final, pacotes finais instalados e atualização | BLOQUEADO | Ainda faltam domínio e acesso à publicação, aprovação do ambiente, credenciais de assinatura e dispositivos dos canais. |

## Configuração e canais

No ambiente GitHub `production`, use `VITE_SUPABASE_URL` do projeto acima e a chave `sb_publishable_`. A publicação web e as tags de distribuição usam `https://workeasy.ia.br` como origem padrão. Para usar outra origem autorizada, defina `VITE_SITE_URL` nesse ambiente e ajuste as URLs de autenticação no Supabase. Os workflows usam `5511997594545` para Concierge e SAC e `email` para login quando as variáveis correspondentes estão vazias. O e-mail de SAC, os dados públicos da empresa, a situação dos textos legais e o DSN Sentry são lidos da configuração existente quando definidos. Publique textos legais com status `vigente` somente após a decisão registrada pela operação.

Nos builds locais de produção exporte a origem canônica em `VITE_SITE_URL` e também `VITE_LOGIN_METHODS=email`, `VITE_SAC_WHATSAPP=5511997594545` e `VITE_CONCIERGE_WHATSAPP=5511997594545`. Os scripts móveis fixam o perfil de loja, roteador e SHA. Cada alteração em valores `VITE_*` requer recompilação. O perfil sem configuração continua disponível para desenvolvimento e CI de smoke. Tokens administrativos, senhas, chaves de assinatura e segredos de integrações ficam fora de `VITE_*`.

O workflow Pages preserva o destino Direct Upload existente e a aprovação do ambiente `production`. Configure o nome e ID da conta no GitHub e use o token Pages já autorizado. Os arquivos públicos de associação permanecem vazios enquanto dependerem de valores de exemplo. Associação Android exige o certificado do APK direto e o certificado de assinatura de apps do Google Play. Associação iOS exige o Team ID do proprietário e a entitlement correspondente.

A tag é `vX.Y.Z`, com a versão de `apps/web/package.json` e `tauri.conf.json`, em uma revisão integrada à `main`. A tag pede aprovação de `production` e gera uma prerelease de PWA/desktop. O manifesto registra nome, bytes, SHA-256, arquitetura, commit, ambiente e assinatura. O workflow confere de novo os arquivos baixados da prerelease e inclui o SBOM npm e o inventário de licenças declarado pelo Cargo. O deploy em HTTPS tem fluxo próprio e valida o domínio canônico ao final.

Para Android, instale as dependências travadas com `npm ci` e execute `bash scripts/android-release.sh` com `APP_VERSION_CODE`, `APP_VERSION_NAME`, SDK 36, build-tools 36.0.0 e `android/keystore.properties` da chave existente. O script confere a assinatura e lê o bundle de dentro de ambos os pacotes. Para iOS, execute `bash scripts/ios-release.sh` em macOS com o Xcode compatível com a loja, Team ID, `IOS_BUILD_NUMBER`, certificado e provisionamento válidos e o plist de exportação App Store Connect. O script confere assinatura, arm64 e configuração na IPA exportada. TestFlight e Google Play recebem os pacotes por suas contas proprietárias. Preserve a identidade do pacote e os números já utilizados.

Em 25/11/2026, o Google Play exige alvo Android 16/API 36 para novos apps e atualizações de telefone. O App Store Connect exige Xcode 26 ou superior com SDK iOS/iPadOS 26 ou superior. Essas exigências de compilação são independentes das versões mínimas dos aparelhos definidas no projeto. [Google Play](https://support.google.com/googleplay/android-developer/answer/11926878) · [Apple](https://developer.apple.com/news/upcoming-requirements/)

A função de venda Pro e a linha de cuidado são ocultadas nos perfis móveis de loja. A IA da primeira versão fica desabilitada no perfil iOS. O verificador de bundle identifica o perfil, e os testes de interface verificam o comportamento. O código dos recursos permanece no bundle. Cadastro, conta, busca, pedido, proposta, aceite, agenda, orçamento, avaliação, suporte e exclusão precisam de ensaio instalado em cada perfil. Pagamentos, upload, administração e recursos restritos precisam de papéis e configuração compatíveis com cada ensaio.

## Atualização e recuperação

- **Android e iOS.** Atualize pelo canal original com a mesma identidade, assinatura compatível e número de build crescente. Teste o APK direto e a versão distribuída pela Play separadamente. Com Play App Signing, a assinatura da versão distribuída pode ser diferente da assinatura do APK direto. O downgrade pode ser impedido pelo sistema. Publique uma correção com número maior quando precisar recuperar uma versão nas lojas.
- **Desktop.** Execute o instalador EXE/MSI ou DEB sobre a instalação anterior pelo mesmo formato e identidade, substitua o AppImage ou atualize o app no macOS pelo DMG. Compare o SHA-256 da distribuição e teste a presença de sessão e dados após reiniciar. Registre um ensaio de instalação limpa, atualização e remoção por sistema e arquitetura. Use os mecanismos normais de confiança do sistema.
- **Web/PWA.** Valide a versão depois da ativação do service worker e reabertura da PWA. Para recuperar o site, selecione um deploy anterior no Pages somente depois de verificar compatibilidade com o banco e as funções que permanecem em produção.
- **Backend.** Identifique a revisão implantada e verifique o ponto de recuperação antes de qualquer alteração. Preserve o histórico de migrações e encaminhe reparos por migração nova. A reversão do frontend não reverte o banco. Use a versão anterior de uma Edge Function apenas se a configuração e o esquema atuais forem compatíveis.

No Linux, o job de homologação usa os pacotes do próprio workflow e a pré-release `v0.1.1` como referência, com SHA-256 conferido. Em Ubuntu 22.04 x86_64 sem rede, ele abre a versão anterior, instala o DEB candidato por cima e substitui manualmente o AppImage. Quando os dois DEBs declaram a mesma versão, o job dá um sufixo de ordenação inferior ao pacote de referência, preservando o executável. As duas versões do AppImage devem montar via FUSE. O job exige janela visível nas duas revisões e preservação de um marcador fictício no diretório de dados do WebView após cada atualização. A homologação de sessão autenticada, reconexão e distribuição assinada usa os pacotes finais e os aceites por canal. [Workflow multiplataforma](../../../../.github/workflows/web-release.yml) · [Ensaio Linux](../../scripts/check-linux-installers.sh)

O ensaio de recuperação do Storage usa um arquivo binário fictício e dois buckets privados da stack local. A cópia fica fora do bucket original. Depois da remoção do original, o teste exige SHA-256 e tipo iguais, ausência do arquivo incluído após o ponto da cópia e recusa de download anônimo no destino. Esse ensaio complementa o de Auth e perfis em bancos descartáveis. O aceite hospedado exige um destino autorizado e a verificação dos arquivos e permissões da operação. [Ensaio do Storage](../../scripts/e2e-functions.mjs) · [Backups do Supabase](https://supabase.com/docs/guides/platform/backups)

Para todos os ensaios, anote data, versão, sistema, arquitetura, dispositivo, SHA-256, ambiente, ação, duração observada e resultado PASSOU, FALHOU, BLOQUEADO ou NÃO APLICÁVEL. Para escrita e pagamentos, confira retomada após queda de rede e a ocorrência de uma única operação. Registre instalação, sessão, permissões, links, arquivos, atualização e remoção no pacote do canal.

Nenhuma despesa adicional foi autorizada ou realizada nesta fase. Certificados, contas de loja e capacidade extra dependem de confirmar o que já está contratado pelo proprietário.

### Ensaios públicos em conexão móvel simulada em 03/12/2026

Na revisão publicada `57ceed1`, o Chromium 156 abriu `/pedido` em viewport de 390 × 844 com latência simulada de 150 ms, 1,6 Mbit/s de download e 0,75 Mbit/s de upload. O formulário ficou visível em 2,9 s numa execução com perfil novo. Com dados fictícios, foi possível avançar até a revisão, onde o envio do pedido exigiu login.

Depois que o service worker assumiu a página, `/pedido` abriu sem conexão e conservou a categoria e a descrição do rascunho. `/entrar` mostrou a tela de indisponibilidade offline. Após reconectar, a descrição voltou à revisão. O cadastro profissional encaminhou ao login com retorno para `/pro/cadastro`. A página do SAC exibiu o link público de WhatsApp, que não foi acionado. O menu público de 390 px não exibiu Cuidado. O ensaio não enviou pedido, OTP ou mensagem.

A jornada com sessão autenticada em 4G físico e o atendimento com contatos autorizados continuam pendentes. [Revisão pública](https://workeasy.ia.br/.well-known/workeasy-release.json) · [Aceite de sessão e rede móvel](https://linear.app/guilherme-capel/issue/GUI-115/p3-p6-e-p14-validar-revisao-implantada-e-jornada-no-site)

### Publicação de `d6d58e1` em 03/12/2026

O [workflow protegido](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47142077405) publicou a revisão no Cloudflare Pages após a aprovação do ambiente. Os domínios `workeasy.ia.br` e `www.workeasy.ia.br` serviram `d6d58e16261ece642aba9ee97a0bade170826e2b` no [marcador público](https://workeasy.ia.br/.well-known/workeasy-release.json). O mesmo commit já havia sido [publicado no Supabase](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47141815625).

O healthcheck independente conferiu HTML, HTTP 200 e os cabeçalhos da revisão em 13 rotas: `/`, `/servicos/`, `/entrar`, `/pedido`, `/pedidos/projeto`, `/sac`, `/privacidade`, `/termos`, `/excluir-conta`, `/corridas`, `/corridas/convite`, `/corridas/motorista` e `/pro/cadastro`. Em Chromium com viewport de 390 × 844, o pedido manual e o SAC renderizaram. O convite exigiu login e manteve o retorno para a própria rota. A página de projeto encaminhou a sessão anônima ao login, também com retorno preservado. Em perfil novo, o service worker instalado pelo aplicativo foi ativado e serviu uma recarga de `/pedido` em modo offline.

A conferência técnica da revisão está registrada no [GUI-115](https://linear.app/guilherme-capel/issue/GUI-115/p3-p6-e-p14-validar-revisao-implantada-e-jornada-no-site). A sessão autenticada, o ensaio em 4G físico e o atendimento pelos contatos autorizados continuam pendentes.

## Modelos de e-mail de produção

O ensaio de 25/11/2026 recebeu no alias controlado a confirmação padrão por link. O app pede um código numérico de seis dígitos. O usuário temporário permaneceu sem sessão e foi removido após o ensaio.

O workflow Supabase tem o modo `auth_templates_only`. Selecione esse modo com `dry_run=true` para listar os campos divergentes ou com `dry_run=false` para aplicar os dois modelos versionados. Use a branch `main` e o ambiente `production`. O token de gerenciamento precisa ter acesso à leitura e atualização de Auth no projeto WorkEasy. O job limita a atualização aos assuntos e corpos de confirmação e login. Após a publicação, renove o ensaio com um alias controlado para validar o código recebido, a sessão e a remoção da conta de teste.

O deploy web verifica se os dois modelos remotos correspondem ao repositório antes de publicar. Também confirma que a origem canônica pertence ao projeto Pages, que a branch de produção é `main` e que o domínio personalizado, quando usado, está ativo. Ao final, o workflow verifica que o endereço público serve o SHA publicado em `/.well-known/workeasy-release.json` e repete as sondagens das rotas.

Em nova verificação de produção, oito agendamentos do banco estavam ativos. Os cinco de frequência subdiária tinham última execução bem-sucedida. A consulta não retornou execução para os três agendamentos diários. O cofre do projeto ainda precisa das entradas `notify_dispatch_url` e `cron_secret` para o despachante de notificações. O agendamento de `background-check-purge` também precisa de configuração antes de uso operacional.

A função Asaas retornou 503 com `webhook_not_configured` a uma sonda sem credencial e sem evento. Comissão e custódia permanecem desligadas. A validação de cobrança e reentrega no Asaas depende da configuração do ambiente e de credenciais de sandbox.

## Ensaio dos instaladores Windows

O modo manual `windows_install_smoke=true` em Web release builds usa um runner descartável Windows x64. O job gera EXE e MSI, registra SHA-256 e Authenticode e executa cada instalador em um diretório próprio. O ensaio exige a abertura de uma janela do executável instalado e a remoção desse executável após rodar o desinstalador. O tempo observado mede até a abertura da janela. Esse ensaio usa o perfil de verificação. Os testes com backend e assinatura, a atualização entre versões e o uso em máquinas dos usuários permanecem como etapas de aceitação dos pacotes finais.

## Ensaios dos pacotes móveis no Actions

O workflow de distribuição instala o APK debug em Android 15 (API 35, x86_64). A verificação procura o campo de busca dentro do WebView instalado, toca no campo, digita pelo Android, toca em Buscar e confere a rota e o título dos resultados. O ensaio repete o fluxo após encerrar o processo e verifica a remoção do pacote. O acesso de depuração do WebView é o disponibilizado pelo Capacitor na compilação debug. Consulte o resultado do job para o APK e o SHA-256 de cada execução.

Em iOS 26.4, o mesmo ZIP foi baixado, instalado, aberto, reaberto e removido em simuladores de iPhone 17 Pro e iPad Pro de 13 polegadas (M5). Ambos os ensaios passaram para o ZIP com SHA-256 `a91d920cd7f43b4ad3999993c08fae28f4fea8eae96109e667ff4c398b93a140`. TestFlight, aparelhos físicos e login em produção continuam pendentes. [Ensaio iPhone](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45698844719/job/139505743143) · [Ensaio iPad](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45698844719/job/139505743164)
