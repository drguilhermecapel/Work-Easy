# Auditoria de permissões · 29/11/2026

Escopo: [issue #61](https://github.com/drguilhermecapel/Work-Easy/issues/61), banco WorkEasy de produção e candidato de engenharia O17. A inspeção do ambiente real foi somente leitura. As mudanças propostas são migrações aditivas no repositório, com regressões no CI; esta nota não registra implantação nem homologação de operação.

## Evidência consultada

O projeto estava `ACTIVE_HEALTHY`, PostgreSQL 17.12, com 109 migrações aplicadas, até `20261124100010`. Em 29/11 às 16:22 UTC, o Security Advisor informou 8 funções `SECURITY DEFINER` executáveis por visitante e 44 por usuário autenticado. As 8 públicas fazem parte das 44; não são 52 funções diferentes. Também informou cinco tabelas com RLS sem política e a proteção de senhas vazadas desabilitada.

A consulta dos catálogos confirmou:

- zero tabelas do esquema público sem RLS;
- zero views públicas com direitos do proprietário;
- zero funções `SECURITY DEFINER` em `public`/`private` sem `search_path` fixado;
- as 13 funções administrativas públicas consultadas chamam `private.require_admin()` antes de acessar os dados administrativos.

## Superfície pública intencional

| Função | Finalidade e limite inspecionado |
|---|---|
| `search_providers` | Busca pública limitada a prestadores aprovados, perfis ativos e ocupações autorizadas; bloqueios respeitados. |
| `get_provider_page` | Página pública do prestador aprovado e dados publicados de suas ocupações. |
| `slug_available` | Disponibilidade do endereço público do perfil. |
| `is_provider_approved` | Predicado booleano sobre o estado público do prestador. |
| `available_slots` | Disponibilidade pública; tratamento específico da privacidade dos plantões de cuidado. |
| `get_quote_by_token` | Consulta por token de orçamento compartilhado, excluindo rascunhos. |
| `respond_quote` | Resposta ao orçamento por token; trava a linha e valida prazo, estado, titular e total esperado. |
| `is_admin` | Predicado do papel da própria sessão, usado pelas políticas; não lista administradores. |

O acesso por token é a capacidade prevista para orçamento sem conta. A auditoria não substituiu esse contrato por autenticação obrigatória. A lista pública já é fiscalizada por `12_rls_matrix.test.sql`, e os fluxos de orçamento têm testes próprios.

## Ajuste de autorização administrativa

Antes, `is_admin()` consultava apenas a existência da associação em `admins`. Um perfil encerrado com associação retida ou restaurada poderia continuar satisfazendo o predicado enquanto seu JWT fosse aceito. A migração `20261129162415_active_administrator_authorization.sql` exige também `profiles.deleted_at is null`.

O teste `211d_active_administrator.test.sql` cobre visitante, tentativa de elevação por metadados editáveis, administrador ativo, associação restaurada de perfil excluído, tentativa de alterar configuração e leitura de perfil alheio com o JWT anterior. A remoção de associações na exclusão continua existindo; a autorização deixa de depender exclusivamente desse efeito do gatilho.

## Tabelas com RLS sem política

`assist_usage`, `assist_usage_events`, `trial_claims` e `user_blocks` são tabelas com bloqueio intencional de acesso direto do cliente. São usadas pelas funções controladas de quota, teste gratuito e bloqueio entre contas. `private.notification_daily_counts` é um contador interno. Não criar política permissiva para eliminar um aviso: isso ampliaria o acesso.

As regras e permissões são cobertas por `12_rls_matrix.test.sql`, `126_helper_execute_grants.test.sql` e pelos testes dos respectivos domínios. O aviso do Advisor permanece informativo enquanto esse contrato for o desejado.

## Pendências e verificação de entrega

- Executar o CI da revisão integrada, incluindo os novos testes e a matriz entre contas.
- Aplicar as migrações pelo workflow de produção e repetir a leitura dos catálogos e do Advisor.
- Conferir a proteção de senhas vazadas no plano contratado, sem adquirir plano ou mudar o método de autenticação automaticamente. O produto usa login por código; os testes locais também usam senha.
- Os 44 avisos de função privilegiada não equivalem a 44 vulnerabilidades, nem esta inspeção é um teste de penetração. A evidência de cada domínio continua nos testes de autorização e nos fluxos reais ainda a homologar.

Referências: [funções e privilégios](https://supabase.com/docs/guides/database/functions), [aviso de função anônima](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [aviso de função autenticada](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [RLS sem política](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [proteção de senhas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Painéis de mobilidade em 01/12/2026

Após a publicação de `c4c1a767`, a leitura do catálogo de produção conferiu nove RPCs do placar O17, cinco do console de liberação e três do painel de medição. As 17 rotinas tinham `search_path` fixado, execução para `authenticated` e execução negada para `anon`. As três do painel de medição também tinham execução para `service_role`. Suas chamadas no produto vêm do painel autenticado e cada função verifica o papel administrativo. [Publicação do banco](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46729061344) · [Painel de medição](../../pages/admin/RidePilot.tsx)

A migração de permissões do piloto remove a concessão para `service_role` nas três assinaturas de medição. A regressão confere os papéis de execução, recusa a inclusão, o encerramento e a leitura por um cliente comum e preserva a medição por um administrador. As guardas do placar e do console de liberação são verificadas nas respectivas suítes. [Medição](../../supabase/tests/database/148_ride_pilot_signals.test.sql) · [Placar O17](../../supabase/tests/database/209_o17_scoreboard.test.sql) · [Console de liberação](../../supabase/tests/database/210a_ride_activation_console.test.sql)

## GPS, notificações de oferta e dossiês

A leitura do catálogo de produção encontrou 12 RPCs com execução para `authenticated` e `service_role`. O aplicativo as chama com a sessão autenticada para transmitir e ler a posição, cadastrar o dispositivo ou acessar o dossiê. A Edge Function de arquivos consulta as permissões do dossiê com a sessão da pessoa antes de usar o cliente de serviço no bucket. A migração remove a concessão de `service_role` das 12 RPCs e mantém as guardas por identidade e papel.

O backend conserva cinco RPCs exclusivas para selecionar e confirmar alertas, anexar arquivos com upload validado e expurgar documentos. A matriz pgTAP confere os dois conjuntos de permissões. A homologação do agendador e a prova em aparelhos físicos seguem em A5. [GPS e alertas](../../supabase/tests/database/148_ride_pilot_signals.test.sql) · [Dossiês](../../supabase/tests/database/146_ride_driver_dossiers.test.sql)

## Cotação, consentimento, despacho e navegação

As chamadas do aplicativo e da Edge Function de navegação usam a sessão da pessoa para identificar o passageiro, o motorista ou o operador. A migração de permissões da jornada retira a concessão de execução para `service_role` em 16 assinaturas desse fluxo. As autorizações por papel, vínculo com o trecho e janela de embarque continuam nas funções. As rotinas de medição de rota e entrega de alertas usam o cliente de serviço em suas respectivas Edge Functions. A matriz confere a separação desses acessos. [Comandos da jornada](../../supabase/tests/database/140_ride_network.test.sql) · [Pontos visíveis por participante](../../supabase/tests/database/141_ride_points.test.sql)

Após a publicação de `b9c4063`, a leitura do catálogo confirmou os papéis esperados em 40 assinaturas de jornada, alertas, dossiês, medição e placar. A mesma revisão mostrou uma concessão adicional ao serviço nas três rotinas de consulta, proposta e decisão de alteração da rota. O aplicativo faz essas chamadas com a sessão do participante. A migração retira a concessão adicional. Os testes verificam permissões, consentimento por papel e visibilidade das paradas em corrida vinculada a atendimento. [Banco publicado](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46848260179) · [Alterações de rota](../../supabase/tests/database/201c_ride_route_amendments.test.sql)

## Revalidação do Advisor em 03/12/2026

Às 16h54 UTC, o Advisor registrou 146 tabelas com RLS sem política, oito rotinas `SECURITY DEFINER` sinalizadas para `anon`, 363 para `authenticated` e um aviso sobre proteção contra senha vazada. Essas contagens descrevem os avisos e a exposição por papel. A autorização interna de cada família continua em auditoria. [RLS sem política](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) · [Execução anônima](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) · [Execução autenticada](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) · [Proteção de senhas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

O catálogo confirmou 142 tabelas em `private` e quatro em `public` com RLS e sem política. Nenhuma das 146 concedia acesso por tabela ou coluna a `anon` ou `authenticated`. O papel `service_role` tinha privilégios nas quatro tabelas públicas. Os casos de RLS sem política seguem bloqueados para o cliente.

Em `trial_claims`, a função de assinatura lê, insere e libera a reserva de teste gratuito por exclusão. A leitura de produção encontrou oito permissões para o papel de serviço, incluindo cinco além dessas operações. A migração versionada deixa apenas `SELECT`, `INSERT` e `DELETE`. O ensaio em PostgreSQL descartável reproduziu o grant padrão, conferiu os três privilégios resultantes e executou a inserção, leitura e exclusão. Uma tentativa de atualização retornou `42501`. A publicação protegida de `1789afd` aplicou a correção. A leitura posterior confirmou apenas as três permissões esperadas no catálogo hospedado. [Publicação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47179851124). [Migração](../../supabase/migrations/20261203165725_trial_claims_service_grants.sql) · [Teste](../../supabase/tests/database/116_trial_claims.test.sql)

## Tabelas de quota de IA em 04/12/2026

O catálogo de produção confirmou RLS nas duas tabelas de quota de IA. `service_role` tinha privilégios diretos em `public.assist_usage`, `public.assist_usage_events` e na sequência de identidade dos eventos. As quatro rotinas que referenciam essas tabelas no catálogo são `expire_stale`, `begin_ai_pilot_call`, `run_retention_purge` e `take_assist_quota`. Todas executam com os direitos de seu dono, `postgres`. As Edge Functions usam as RPCs de quota.

A migração revoga as concessões diretas das tabelas e da sequência para `service_role`. O pgTAP confere o isolamento e repete a jornada que concede a quota e mantém o limite. A retenção continua nas rotinas existentes. A confirmação em produção segue o fluxo protegido e a releitura do catálogo. [Migração](../../supabase/migrations/20261204131629_assist_quota_service_grants.sql) · [pgTAP](../../supabase/tests/database/122_assist_quota_sliding_window.test.sql)

A publicação protegida aplicou `20261204131629`. A leitura posterior confirmou RLS nas duas tabelas, ausência de grants diretos para o papel de serviço nas tabelas, colunas e sequência, e as três RPCs públicas de quota reservadas ao serviço. [Publicação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/47344490349/job/145080525946)

## Bloqueios entre contas em 04/12/2026

O catálogo hospedado confirmou RLS ativo, ausência de políticas e de grants por coluna em `public.user_blocks`. A tabela concedia oito privilégios diretos a `service_role`. As cinco rotinas que acessam a tabela no catálogo executam com os direitos de `postgres` e concentram cadastro, consulta, desbloqueio e remoção dos registros no encerramento de conta. O aplicativo chama as RPCs com a sessão da pessoa.

A migração revoga o acesso direto do papel de serviço. O pgTAP confere os privilégios e a recusa de leitura direta, além de cobrir a jornada de bloqueio, incluindo a ocultação da identidade de quem abriu um pedido. [Migração](../../supabase/migrations/20261204135200_user_blocks_service_grants.sql) · [pgTAP](../../supabase/tests/database/120_pilot_reports_blocks_metrics.test.sql)

## Rotinas de bloqueio e denúncia em 11/12/2026

A leitura somente leitura do catálogo hospedado em 11/12/2026 encontrou 30 funções `SECURITY DEFINER` do esquema `public` executáveis por `authenticated` e por `service_role`, e não por `anon`. Três delas são chamadas por Edge Functions com o papel de serviço e mantêm a permissão: `service_commission_options` e `service_pro_sales_allowed` (cobranças e assinaturas) e `transition_booking` (webhook do Asaas). As outras só são chamadas pelo aplicativo com a sessão da pessoa.

Esta etapa trata das seis rotinas de bloqueio e denúncia: `block_provider`, `block_request_author`, `unblock_user`, `my_blocks`, `report_content` e `report_review`. Todas pertencem a `postgres`, usam `search_path` vazio e dependem de `auth.uid()`, diretamente ou por `private.add_block` e `report_content`. A migração revoga a execução do papel de serviço, e o pgTAP confere a permissão de cada assinatura e a recusa da listagem pelo papel de serviço. As demais funções com execução dupla seguem para as próximas etapas. [Migração](../../supabase/migrations/20261211140000_safety_session_grants.sql) · [pgTAP](../../supabase/tests/database/120_pilot_reports_blocks_metrics.test.sql)

## Rotinas da linha de cuidado em 11/12/2026

A segunda etapa da mesma leitura trata das seis rotinas de plantões de cuidado: `offer_shift`, `accept_shift_offer`, `cancel_shift`, `caregiver_shifts`, `check_in` e `submit_daily_report`. No catálogo, todas pertencem a `postgres`, usam `search_path` vazio e são executáveis por `authenticated` e `service_role`. Elas identificam a pessoa por `auth.uid()` ou pelos auxiliares de sessão (`public.is_admin` e `private.owns_household`), e só o aplicativo as chama (`services/care.ts`). A exclusão de conta usa `cancel_shifts_for_user_deletion`, que mantém a permissão do papel de serviço. A migração revoga a execução do papel de serviço nas seis rotinas, e o pgTAP confere cada assinatura e a permissão mantida na exclusão de conta. [Migração](../../supabase/migrations/20261211150000_care_shift_session_grants.sql) · [pgTAP](../../supabase/tests/database/09_care.test.sql)

## Demais rotinas de sessão em 11/12/2026

A terceira etapa fecha a lista da leitura de 11/12/2026 com mais 14 rotinas. Quatro são da jornada do motorista: `driver_save_preferences`, `driver_airport_queue`, `driver_preferences` e `driver_release_reservation`. Cinco são de pedidos, propostas e agendamentos: `accept_proposal`, `book_direct`, `create_own_booking`, `mark_quote_completed` e `open_requests_for_me`. Cinco são do cadastro e da conta do prestador: `become_provider`, `submit_provider_for_review`, `withdraw_background_check`, `accept_service_commission` e `care_access`. Todas identificam a pessoa por `auth.uid()`, direto ou por `private.require_ride_feature`, e só o aplicativo as chama com a sessão. Nenhum teste de banco ou de integração as chama com o papel de serviço.

Quatro funções mantêm o papel de serviço de propósito. Edge Functions chamam `service_commission_options`, `service_pro_sales_allowed` e `transition_booking`, e `compute_platform_fee` tem um ramo próprio para o papel de serviço. Um arquivo pgTAP novo confere as duas listas e a recusa de uma rotina de sessão ao papel de serviço. [Migração](../../supabase/migrations/20261211151000_session_routine_service_grants.sql) · [pgTAP](../../supabase/tests/database/219_session_routine_grants.test.sql)

## Publicação das rotinas de sessão em 11/12/2026

A publicação protegida de `e3e3b3e`, sem ensaio e sem Edge Functions, aplicou `20261211140000`, `20261211150000` e `20261211151000` e o catálogo. A leitura posterior confirmou as três migrações registradas e as 26 rotinas revogadas sem execução para `service_role`, mantendo `authenticated` e sem `anon`. Entre as funções `SECURITY DEFINER` do esquema `public`, só as quatro mantidas de propósito seguem executáveis por `authenticated` e por `service_role`. `cancel_shifts_for_user_deletion` mantém o papel de serviço. O Security Advisor, relido em seguida, repete o quadro desta nota: oito funções públicas para `anon`, 146 tabelas com RLS sem política e a proteção contra senhas vazadas desligada. [Publicação](https://github.com/drguilhermecapel/Work-Easy/actions/runs/48883156968)

## Rotinas de sessão abertas ao serviço em 31/12/2026

Função nova do esquema `public` nasce executável por todos, visitante inclusive, até a migração retirar de `public`; o `service_role` continua com a execução se a migração não o citar. A leitura do catálogo da cópia local em 31/12/2026 encontrou 13 rotinas criadas depois das etapas acima que ficaram assim: `admin_seed_ride_position`, `admin_set_market_dispatch`, `booking_address`, `set_booking_address`, `my_devices`, `register_device`, `my_private_records`, `my_receiving_key`, `notification_opened`, `renotify_request`, `request_live_status`, `request_responders` e `set_weekly_hours`. Elas são chamadas só com a sessão da pessoa: pelo aplicativo e, na cópia dos dados, pelas visões `my_devices_export` e `my_private_records_export`. A migração retira a execução do papel de serviço.

O pgTAP confere cada assinatura e passa a comparar o conjunto inteiro: entre as funções `SECURITY DEFINER` do esquema `public`, só 12 ficam executáveis por `authenticated` e por `service_role`. Oito também são lidas por visitante (`available_slots`, `get_provider_page`, `get_quote_by_token`, `is_admin`, `is_provider_approved`, `respond_quote`, `search_providers` e `slug_available`) e quatro são as mantidas de propósito. Uma função nova que ficar aberta aos dois papéis falha no teste até alguém dizer por quê. [Migração](../../supabase/migrations/20261231125001_receiving_accounts_and_service_grants.sql) · [Conjunto](../../supabase/tests/database/219_session_routine_grants.test.sql) · [Assinaturas](../../supabase/tests/database/20261231_receiving_accounts_and_service_grants.test.sql)
