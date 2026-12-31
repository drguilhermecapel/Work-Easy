# Auditoria das funções do banco · 31/12/2026

Fecha a parte de engenharia da [issue #61](https://github.com/drguilhermecapel/Work-Easy/issues/61). Continua a [auditoria de permissões](auditoria-de-permissoes-20261129.md) e a [revisão do Security Advisor](security-advisor-20261213.md). Todo o trabalho foi feito em **cópias locais** do banco, montadas com as migrações do repositório. A produção não foi lida nem alterada por esta revisão.

## O que foi conferido

| Item | Quantidade |
|---|---|
| Funções de `public` que a API executa | 543, todas lidas e classificadas |
| Quem as executa, depois da correção | 440 só a pessoa conectada, 80 só o papel de serviço, 11 visitante e pessoa conectada, 8 os três papéis, 4 pessoa conectada e papel de serviço |
| Funções `SECURITY DEFINER` sem `search_path` fixo | 0 |
| Tabelas de `public` sem RLS | 0 |
| Políticas de acesso, permissões de tabela e de coluna, gatilhos de proteção | todos os das tabelas que a API alcança |
| Arquivos, tempo real, visões e tarefas agendadas | 2 depósitos, privados; tempo real só nas 2 tabelas da caixa de avisos; 8 visões públicas, com `security_invoker`; 37 tarefas, sem segredo no texto |
| Edge Functions | 38, com os módulos que compartilham |
| Advisor do Supabase na cópia local (`supabase db advisors`, CLI 3.8.0), antes e depois | Um aviso de segurança a mais, informativo: a tabela nova tem RLS e não tem política, de propósito. Nenhuma função do produto com `search_path` solto |

**Como.** Nove frentes leram cada função com as auxiliares que ela chama, as telas e as Edge Functions que a usam, e tentaram usá-la nos papéis de visitante, cliente A, cliente B, prestador A, prestador B, administrador e conta encerrada, com identificadores de outras pessoas. Um robô chamou as funções como alguém de fora, com combinações de argumentos, e comparou o resultado com o esperado. Depois, outra equipe tentou derrubar cada achado, reproduzindo pelo caminho do app. Só entrou aqui o que foi reproduzido. Por fim, nove revisores leram as correções prontas, cada um por um ângulo (segurança, regras já decididas, corridas, dinheiro, atualização com dados reais, travas, testes, textos). Corrigido o que apontaram, outros seis tentaram derrubar o resultado, e o que confirmaram também foi corrigido. Duas rodadas finais, com sete revisores, conferiram números, textos e a publicação.

**Matriz de acesso.** [`matriz-de-acesso.csv`](../operacao/evidencias/2026-12-31-auditoria-funcoes/matriz-de-acesso.csv) guarda o que o banco respondeu, já com as oito migrações, a 51 ações sobre registros do cliente A e do profissional A. Oito identidades tentaram cada uma: visitante, clientes A e B, profissionais A e C, conta encerrada, administração e papel de serviço. As respostas são `sim`, `não vê` (a linha não aparece), `não muda nada`, `recusado` (a função recusa) e `sem permissão` (o papel não executa); a última coluna diz o que ficou na auditoria. É uma amostra dos fluxos principais: passa por 19 das 543 funções. As corridas não estão nela: os testes dos dois temas conferem os papéis delas. Os testes pgTAP chamam 533 funções, e o robô e o ensaio de ponta a ponta chamam as outras 10.

**Funções sem chamada no código.** Na coluna `chamada_pelo_codigo` do inventário, 42 dizem `não`. Doze são usadas dentro do banco (outra função, visão, política ou tarefa agendada) e `custom_access_token_hook` é o gancho de entrada do Supabase. As outras 29 ninguém chama hoje: 22 da pessoa conectada, `ride_external_direct_public`, que o visitante também executa, e 6 do serviço. Conferem quem chama como as demais e ficaram como estavam; retirar a permissão das que não vão voltar é outra decisão.

**Limites.** É leitura de código e ensaio local, não um teste de invasão. O Asaas, o WhatsApp e o e-mail foram simulados. O painel de produção (Security Advisor e configurações de entrada) precisa ser relido depois da publicação.

## O que muda

Cada linha é uma regra do banco, com o teste que a confere.

### Atendimentos e contato

Migração [`20261231120001_booking_answers_and_contact.sql`](../../supabase/migrations/20261231120001_booking_answers_and_contact.sql); testes em [`20261231_booking_answers_and_contact.test.sql`](../../supabase/tests/database/20261231_booking_answers_and_contact.test.sql).

| Regra | Onde |
|---|---|
| Só responde um atendimento quem ainda faz parte dele, a administração ou o servidor. | `transition_booking` |
| O profissional aceita o pedido de horário que ainda espera resposta: até 48 horas, antes do horário marcado, com a conta do cliente ativa e sem bloqueio. Recusar e cancelar valem sempre. | `transition_booking` |
| A observação muda enquanto o serviço está vivo e sem bloqueio entre os dois. Excluir a conta continua apagando o texto. | `private.guard_booking_notes`, gatilho `bookings_12_notes` |
| Serviço fora do catálogo não recebe pedido de horário nem agendamento na hora, nem de uma página que já estava aberta. O que já foi pedido continua; a agenda própria e os plantões não passam por essa regra. | `book_direct`, `book_instant` |
| Uma proposta não é aceita para um dia de folga do profissional; ela continua aberta para outro dia. | `accept_proposal` |
| O bloqueio não impede fechar o plantão de equipe já trabalhado e conferido. Reserva nova entre os dois segue recusada. | `private.refuse_blocked_booking` |
| O atendimento da agenda própria tem começo, fim e até 60 dias. Nenhum atendimento é gravado sem as duas datas; um antigo sem fim continua podendo ser pago, concluído ou cancelado. | `create_own_booking`, `private.local_days`, gatilho `bookings_05_period` |
| Depois de um bloqueio, o perfil do outro lado (nome, telefone e cidade) é lido até 7 dias depois do fim combinado, marcado como feito ou não, ou enquanto há um problema em análise; a confirmação do cliente encerra antes. Sem bloqueio nada muda. Conta encerrada não lê o perfil de ninguém. | `private.shares_contact`, `private.share_booking_contact` |
| Com bloqueio, o endereço que falta ainda pode ir uma vez, para o serviço combinado acontecer. O que já foi não muda mais, e o profissional o lê até 7 dias depois do fim combinado. | `set_booking_address`, `booking_address` |

### Pedidos, orçamentos e "chamar agora"

Migração [`20261231121001_requests_quotes_and_calls.sql`](../../supabase/migrations/20261231121001_requests_quotes_and_calls.sql); testes em [`20261231_requests_quotes_and_calls.test.sql`](../../supabase/tests/database/20261231_requests_quotes_and_calls.test.sql).

| Regra | Onde |
|---|---|
| A data de criação do orçamento é a do servidor; o limite de 30 por dia conta por ela. | gatilho `quotes_00_created_at` |
| Item de orçamento é descrição, quantidade com até 3 casas decimais e preço, e nada mais. Orçamento antigo segue sendo respondido e apagado. | `private.compute_quote_total` |
| O cliente aceita o orçamento que está na tela dele: se o texto, os itens ou a validade mudaram, a página mostra de novo. A auditoria guarda o total e a versão respondidos. | `get_quote_by_token`, `respond_quote` |
| Os avisos de um pedido saem sempre na mesma ordem, para dois pedidos simultâneos não se pararem. | `private.notify_new_request`, `renotify_request`, `private.send_request_offers` |
| Uma chamada só vai para quem ainda pode ser chamado, e sai da tela de quem já não pode aceitá-la. | `private.send_request_offers`, `my_request_offers` |
| O texto do pedido não muda com chamada no ar nem depois que alguém fica com o serviço. Com a chamada no ar, dia, período e urgência seguem livres; depois que alguém fica com o serviço, só a urgência. Conta encerrada não abre nem reescreve pedido, e os que estavam abertos são cancelados. | `private.guard_request`, `private.request_called`, `private.cancel_open_requests` |
| A faixa de preço de "chamar agora" não depende de plantão de cuidado, e a casa vê as horas de plantão de um cuidador só enquanto tem com ele um plantão atual (DD29, DD50). | `call_now_range`, `call_now`, `available_slots` |

### Plantões de cuidado e equipes

Migração [`20261231122001_care_shifts_and_teams.sql`](../../supabase/migrations/20261231122001_care_shifts_and_teams.sql); testes em [`20261231_care_shifts_and_teams.test.sql`](../../supabase/tests/database/20261231_care_shifts_and_teams.test.sql).

| Regra | Onde |
|---|---|
| O bloqueio entre a família e o cuidador vale para oferta e aceite de plantão, nos dois sentidos. O plantão já designado segue até o fim (DD63), sem o primeiro nome da pessoa cuidada. Conta encerrada não oferece plantão. | `offer_shift`, `accept_shift_offer`, `caregiver_shifts` |
| O plantão devolvido volta só para os convidados que ainda podem aceitar. | `cancel_shift` |
| A observação do plantão pode ser corrigida até ele acabar e não muda com bloqueio. Entrada, saída e relatório não são afetados. | `private.guard_shift_notes`, gatilho `shifts_12_notes` |
| Todo plantão tem começo e fim, com até 60 dias. Um antigo sem data não é designado a ninguém; cancelar ou encerrar continua possível. | `private.guard_shift_period`, gatilho `shifts_06_period_taken` |
| A declaração de que a pessoa cuidada tem 18 anos leva a hora do servidor e não se apaga; ano de nascimento de menor é recusado (DD19). | `private.require_adult_declaration` |
| A oferta aberta termina quando o cuidador fica sem nenhuma ocupação de cuidado aprovada. | `private.on_occupation_unapproved`, `private.on_occupation_removed`, `private.expire_care_offers` |
| Excluir a conta de uma família e encerrar as ofertas de um cuidador ao mesmo tempo não se atrapalham: os plantões são travados na mesma ordem. | `cancel_shifts_for_user_deletion` |
| Marcação devolvida para correção fica na auditoria. A aprovação é conferida na entrada; quem já entrou registra a saída. | `team_attendance_action` |
| Quem ainda tinha plantão recebe aviso se quem gerencia a equipe exclui a conta. Remover alguém da equipe encerra os convites ainda não usados. | `private.erase_shift_membership`, `private.drop_shift_member` |

### Cadastro profissional

Migração [`20261231123001_registration_registry_and_limits.sql`](../../supabase/migrations/20261231123001_registration_registry_and_limits.sql); testes em [`20261231_registration_registry_and_limits.test.sql`](../../supabase/tests/database/20261231_registration_registry_and_limits.test.sql).

| Regra | Onde |
|---|---|
| Quem denuncia lê o que escreveu e como a denúncia terminou. O resto fica com a equipe. | permissões por coluna de `content_reports` |
| Documento entra só pela função de envio; a limpeza de certidões não remove arquivo ainda em uso. | permissões de `provider_documents`, `background_check_purge_candidates` |
| A aprovação é do número e do estado de registro que a equipe conferiu: trocar um deles volta para conferência. Um serviço que muda de nome no catálogo continua o mesmo, com a aprovação e o que estava em espera. | `private.apply_registry_rule`, gatilho `provider_occupations_90_unapproved` |
| Número que a equipe recusou continua recusado até a equipe mudar a decisão. Os números saem com a conta. | `private.registry_refusals`, `private.registry_key`, `private.registry_same`, `private.registry_refused`, `private.registry_refusals_forget` |
| Decisão que tira ou nega algo ao profissional diz o motivo. O histórico guarda a UF e os 3 últimos dígitos do número decidido. Duas decisões sobre a mesma pessoa esperam uma pela outra. | `admin_set_provider_status`, `admin_set_occupation_approval`, `admin_set_registry_status`, `admin_review_document`, `private.lock_registration`, `private.refresh_review_date` |
| Limites: endereço da foto até 300 caracteres, cidade até 120, 200 preços e 10 serviços por profissional. Um texto maior que já estava gravado não impede mudar o resto. | `private.refuse_long_text`, `private.limit_provider_services`, `private.limit_provider_occupations` |

### Avaliações, bloqueios e catálogo

Migração [`20261231124001_reviews_blocks_and_catalog_audit.sql`](../../supabase/migrations/20261231124001_reviews_blocks_and_catalog_audit.sql); testes em [`20261231_reviews_blocks_and_catalog_audit.test.sql`](../../supabase/tests/database/20261231_reviews_blocks_and_catalog_audit.test.sql).

| Regra | Onde |
|---|---|
| Uma avaliação entra só com o atendimento, a nota, o comentário e a publicação; id, data, atendimento e pessoas ficam como estão. | permissões por coluna de `reviews`, `private.guard_review_update` |
| Nota e comentário são de quem escreveu. A administração só oculta ou mostra de novo, e isso fica na auditoria, sem copiar o texto. | `private.guard_review_update`, `private.audit_review_publication` |
| Conta encerrada não escreve avaliação, não muda a que deixou e não refaz o perfil nem a página profissional. | `private.check_review`, `private.guard_profile_update`, `private.guard_provider_update` |
| A referência de quem foi bloqueado a partir de um pedido é sorteada e não diz nada sobre a pessoa. | coluna `user_blocks.ref`, `my_blocks`, `unblock_user` |
| Mudança do catálogo feita à mão fica na auditoria com quem fez, o antes e o depois. | `private.audit_catalog_write` |

### Contas de recebimento e funções de serviço

Migração [`20261231125001_receiving_accounts_and_service_grants.sql`](../../supabase/migrations/20261231125001_receiving_accounts_and_service_grants.sql); testes em [`20261231_receiving_accounts_and_service_grants.test.sql`](../../supabase/tests/database/20261231_receiving_accounts_and_service_grants.test.sql).

| Regra | Onde |
|---|---|
| Quando o vínculo de uma conta de recebimento é apagado, a auditoria guarda só o identificador dela no Asaas. A conta que é ou foi de outro prestador não é ligada a ninguém sem conferência (DD80). | `private.drop_payment_secret`, Edge Function `asaas-onboard` |
| A cópia dos dados traz todas as linhas de cada lista. Lista que falha aparece como indisponível, nunca pela metade. | Edge Function `account-export` |
| Funções que respondem sobre a pessoa da sessão só são executadas pela sessão dela. | 13 permissões do papel de serviço |
| A chave Pix conferida é a que recebe: o repasse a lê uma vez, com trava. | `held_payout_open` |
| A partir da primeira confirmação de um telefone, o código enviado ao número é a única chave da conta (DD143). | `private.drop_password_on_phone_confirmation` |

### Corridas: viagem e segurança

Migração [`20261231130001_ride_trips_and_safety.sql`](../../supabase/migrations/20261231130001_ride_trips_and_safety.sql); testes em [`20261231_ride_trips_and_safety.test.sql`](../../supabase/tests/database/20261231_ride_trips_and_safety.test.sql).

| Regra | Onde |
|---|---|
| A restrição alcança a viagem aceita que não começou e a partida de van que ainda não saiu, mesmo quando a ocorrência foi como passageira. O que está a caminho segue, com o plantão. | `private.ride_base_command`, `admin_ride_restrict` |
| Quem dirige lê o motivo e o prazo da restrição e recorre na própria página, sem precisar de uma viagem. | `ride_dashboard_before_waves` |
| Quem só paga ou contratou cancela até o embarque. Viagem com fim em dúvida é resolvida por quem não participou dela. | `private.ride_base_command`, `ride_dashboard` |
| Endereço de mudança de rota aparece para o motorista 30 minutos antes, como na própria viagem. O identificador das contas só vai para a própria pessoa e para a operação. | `ride_amendment_state`, `ride_dashboard` |
| O painel de confiança volta a responder; quem só paga lê a situação e o horário; viagem de dependente fica com o responsável (DD116). | `ride_trust_overview`, `ride_reserve_state`, `ride_companion_progress`, `private.ride_companion_notice_fanout` |
| Quem relatou, dirigiu ou viajou não assume o caso nem decide o recurso dele. Restrição e recurso ficam na auditoria. O bloqueio pedido por quem relatou é sempre do motorista relatado, mesmo que outro já esteja com a viagem. | `ride_block_pair`, `private.ride_case_party`, `private.ride_support_action_legs`, `private.ride_support_queue_legs`, `admin_ride_safety_cases`, `admin_ride_appeals`, `admin_ride_decide_appeal` |
| Abrir um arquivo do dossiê de motorista como revisor deixa registro antes de o link existir. | `ride_dossier_file_path` |
| O bloqueio feito nos serviços vale para formar par nas corridas. A viagem já aceita continua (DD63). | `private.ride_safety_can_pair`, `private.ride_pair_allowed` |

### Corridas: dinheiro e contas

Migração [`20261231131001_ride_money_and_accounts.sql`](../../supabase/migrations/20261231131001_ride_money_and_accounts.sql); testes em [`20261231_ride_money_and_accounts.test.sql`](../../supabase/tests/database/20261231_ride_money_and_accounts.test.sql).

| Regra | Onde |
|---|---|
| Convite de família, empresa ou frota vale enquanto quem o emitiu puder convidar para aquele papel. Quem saiu volta só por convite novo. | `private.ride_consume_account_invite` |
| Vale a última decisão da pessoa sobre o acompanhante e os avisos dele. | coluna `ride_companions.terms_at`, `ride_answer_companion`, `ride_set_companion` |
| Quem sai da frota não leva sozinho o carro que ela registrou até a saída. | `private.ride_fleet_can_serve` |
| Pessoas separadas por bloqueio não entram na mesma viagem compartilhada. Pessoa com restrição não pede van, viagem compartilhada, veículo autônomo nem locação, e o que ela já tinha pedido não é confirmado nem entregue. | `private.ride_pool_place`, `private.guard_ride_pool_pairing`, `private.guard_ride_suspended_person` |
| Valor que ninguém pagou ainda não abate dívida do motorista. O pedido de devolução retém só o valor em discussão, e a carteira e o extrato o mostram à parte. | `ride_order_statement`, `private.ride_wallet_available`, `private.ride_wallet_disputed`, `ride_request_withdrawal`, `ride_claim_withdrawal_send`, `ride_order_desk` |
| Quem dirigiu, viajou, pagou ou dividiu a tarifa não decide nem executa o dinheiro daquela corrida, e quem alugou um carro não decide a própria locação. | `private.refuse_own_ride` em 13 funções, `admin_advance_ride_rental` |
| Custo de viagem interrompida, pagamento, devolução e fim de observação do piloto ficam na auditoria com o autor. Uma devolução preparada de novo guarda quem preparou cada tentativa. | `private.confirm_ride_cost`, `admin_record_ride_cost_disbursement`, `ride_decide_order_review`, `ride_close_observation`, `ride_prepare_order_refund` |

## O que continua aberto de propósito

### Funções que um visitante executa

| Função | Por que é pública e qual o limite |
|---|---|
| `search_providers`, `get_provider_page`, `is_provider_approved`, `slug_available` | Busca e página pública. Só prestador aprovado e conta ativa. O bloqueio vale na busca; a página e os horários continuam abertos por link (DD63); `slug_available` responde só sim ou não. |
| `available_slots`, `instant_options`, `call_now_range` | Horários e faixa de preço antes do cadastro. Sem endereço, sem telefone e sem a ocupação por plantão de cuidado de uma família; plantão de equipe ocupa o horário como um atendimento. |
| `get_quote_by_token`, `respond_quote` | Orçamento sem conta (OP-11). O link é a credencial: identificador aleatório de 122 bits. Rascunho não aparece; o telefone do cliente não sai; o aceite confere situação, validade e o que foi mostrado. |
| `ride_public_progress` | Acompanhar uma corrida compartilhada: link com 256 bits, validade de 60 minutos, revogável, posição arredondada para cerca de 1 km. |
| `ride_network_open`, `ride_guest_price_open`, `ride_external_direct_public`, `driver_waitlist_open` | Dizem só se um recurso está ligado. |
| `register_city_interest`, `log_search_miss`, `track_journey_step`, `report_client_error` | Contagens e erros sem identificar a pessoa: listas fechadas, limpeza de e-mail e telefone e teto por hora ou por dia. |
| `is_admin` | Diz o papel da **própria** sessão; as políticas de acesso dependem dela. |

### Funções que a pessoa conectada e o papel de serviço executam

Doze, e o teste [`219_session_routine_grants`](../../supabase/tests/database/219_session_routine_grants.test.sql) compara o conjunto inteiro: uma função nova que ficar aberta aos dois papéis falha até alguém dizer por quê. Oito o visitante também executa (`available_slots`, `get_provider_page`, `get_quote_by_token`, `is_admin`, `is_provider_approved`, `respond_quote`, `search_providers`, `slug_available`). As outras quatro:

| Função | Por que os dois papéis |
|---|---|
| `transition_booking` | A pessoa responde o próprio atendimento; o aviso de pagamento do Asaas muda a situação pelo papel de serviço. |
| `compute_platform_fee` | A taxa de um atendimento, para quem participa dele, a administração e o serviço de cobrança. |
| `service_pro_sales_allowed` | Diz se a assinatura pode ser vendida: à própria pessoa ou ao serviço. |
| `service_commission_options` | Contratos de comissão da pessoa da sessão. Sem sessão, responde vazio. |

### Tabelas com RLS e sem política

O acesso direto é negado a todos os papéis do app; só funções próprias leem e escrevem. Não criar política para eliminar o aviso do Advisor: isso abriria o acesso.

### Regras de negócio que parecem permissivas e são escolha registrada

| Regra | Decisão |
|---|---|
| Quem respondeu a um pedido aparece para o cliente com primeiro nome, bairro e nota | DD177 |
| Endereço do atendimento só para o profissional daquele atendimento, enquanto ele está vivo | DD179 |
| O bloqueio não desfaz o que já foi combinado, e o bloqueado pode perceber | DD63 |
| Serviço fora do catálogo não recebe pedido novo de cliente; o que já foi pedido continua, e a agenda própria e os plantões não passam por essa regra | `service_retired` |
| A lista de clientes do profissional guarda o nome e o telefone que ele recebeu no aceite; um bloqueio não apaga essa cópia | OP-10 do registro de tratamento |
| Cadastros de corridas (linhas, corredores, tabelas de preço) feitos por uma só pessoa da administração, com registro de auditoria | DD125 |
| Transferência da conta de uma empresa sem novo aceite de quem recebe, desde que já seja administrador ativo | DD118 |
| Suspender um cuidador não cancela o plantão de cuidado já designado; a operação decide caso a caso | [manual do cuidado](../operacao/06-manual-do-cuidado.md), seção 5.6 |
| Primeira chave Pix vale na hora | DD226 |

## Desfazer

O projeto só anda para a frente: uma migração publicada não é editada. Para desfazer uma regra, cria-se uma migração nova com a definição anterior do objeto. [`objetos-alterados.csv`](../operacao/evidencias/2026-12-31-auditoria-funcoes/objetos-alterados.csv) lista cada função, gatilho, tabela, coluna, índice, política e permissão e a migração em que está a definição anterior. Nenhuma das oito migrações usa objeto criado por outra, e um tema pode voltar sem os demais. A exceção é `private.local_days`: ela mudou em `20261231120001`, mas os plantões de `20261231122001` também dependem dela, então a definição antiga só volta com o último dos dois. Fora essa exceção, cada tema foi desfeito sozinho no ensaio local, com os testes dos outros sete passando, e os oito juntos devolveram o catálogo de antes.

A ordem é a contrária da publicação: primeiro o site, depois as Edge Functions, por último o banco, porque o site novo manda a versão do orçamento (`p_version`) para `respond_quote`. Quem desfaz um tema devolve também as permissões dele: `20261231123001` (leitura de `content_reports` pela pessoa conectada, inclusão em `provider_documents` e a política `provider_documents_insert_own`), `20261231124001` (inclusão e alteração em `reviews`) e `20261231125001` (`execute` do `service_role` em 13 funções). Os testes que mudaram com o tema voltam com ele: `12_rls_matrix` (`20261231121001`), `03_providers` (`20261231123001`), `219_session_routine_grants` (`20261231125001`) e `207a_ride_voucher_release_hold` (`20261231131001`). `scripts/security-advisor-readonly.sql` também acompanha o tema: a assinatura de `respond_quote` (`20261231121001`), a contagem de tabelas com RLS e sem política (`20261231123001`) e as 13 funções da sessão (`20261231125001`). Quem desfaz `20261231121001` ou `20261231124001` gera `lib/database.types.ts` de novo.

O que a volta não recupera: os pedidos cancelados por `20261231121001`; a lista de números recusados de `20261231123001`, que recomeça só com os que o cadastro ainda mostrar como rejeitados; e as senhas apagadas por `20261231125001`, que o app não usa.

Nenhuma das migrações apaga dado de pessoa. Três gravam ao serem aplicadas: a lista de números de registro recusados começa com os que o cadastro mostra como rejeitados em contas abertas, cada bloqueio existente ganha a sua referência sorteada, e os pedidos ainda abertos de contas já encerradas são cancelados. As regras novas de tamanho e de datas são gatilhos: valem para o campo que for escrito dali em diante, uma linha antiga continua podendo mudar nos outros campos, e uma cópia do banco volta inteira.

## Depois da publicação

1. Rodar [`security-advisor-readonly.sql`](../../scripts/security-advisor-readonly.sql), que só lê o catálogo: as 14 linhas devem dizer `PASS`.
2. Abrir o Security Advisor do projeto e comparar. Continuam aparecendo, de propósito, 19 funções executáveis por visitante, 456 por pessoa conectada (só as `SECURITY DEFINER`; as 19 estão entre elas) e as tabelas com RLS e sem política.
3. Senha vazada: segue a DD143 (a entrada é por código).

O inventário completo, função por função, está em [`inventario.csv`](../operacao/evidencias/2026-12-31-auditoria-funcoes/inventario.csv).
