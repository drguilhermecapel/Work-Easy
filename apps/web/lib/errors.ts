// Every failure the screens show goes through AppError, so the user always
// reads a sentence in pt-BR and never a raw database or network message.

/** Codes raised by database functions and triggers (docs/ARQUITETURA.md, "Erros do banco"). */
export const DATABASE_ERROR_CODES = [
  'labor_lock',
  'proposal_limit',
  'request_not_open',
  'not_allowed',
  'invalid_transition',
  'slot_unavailable',
  'booking_period_changed',
  'booking_reschedule_busy',
  'booking_reschedule_linked',
  'ride_work_area_frozen',
  'registry_required',
  'documents_missing',
  'review_not_allowed',
  'quote_expired',
  'quote_total_changed',
  'unit_not_allowed',
  'quote_items_invalid',
  'slug_taken',
  'checkin_window',
  'booking_limit',
  'request_limit',
  'availability_limit',
  'availability_overlap',
  'offer_limit',
  'free_proposal_limit',
  'shift_too_long',
  'offer_declined',
  'household_has_shifts',
  'report_limit',
  'block_limit',
  'waitlist_limit',
  'client_has_history',
  'cpf_cnpj_invalid',
  'quote_daily_limit',
  'data_request_limit',
  'request_daily_limit',
  'consent_daily_limit',
  'storage_not_empty',
  'service_split_unavailable',
  'service_split_method',
  'service_split_review',
  'service_commission_only',
  'invalid_ride_evidence',
  'ride_scope_expired',
  'ride_service_changed',
  'ride_driver_expired',
  'ride_pin_required',
  'ride_pin_unavailable',
  'ride_pin_wait',
  'ride_identity_verification_required',
  'ride_recording_notice_required',
  'ride_media_disabled',
  'ride_assistance_requote',
  'ride_already_rated',
  'ride_pair_unavailable',
  'ride_urgent_support_overdue',
  'ride_support_closed',
  'ride_support_off_duty',
  'ride_support_claimed',
  'ride_support_not_owner',
  'ride_support_unstaffed',
  'ride_resolution_proof_required',
  'benefit_unavailable',
  'share_code_unavailable',
  'ride_order_reapproval_required',
  'ride_psp_review',
  'ride_psp_unknown',
  'previous_leg_open',
  'outside_waiting_area',
  'offer_unavailable',
  'invalid_ride_transition',
  'ride_feature_disabled',
  'ride_external_app_unavailable',
  'ride_financial_state',
  'ride_financial_mismatch',
  'ride_operation_conflict',
  'ride_reconciliation_required',
  'driver_has_active_ride',
  'driver_ineligible',
  'driver_not_found',
  'invalid_vehicle',
  'invalid_validity',
  'missing_driver_evidence',
  'invalid_ride_request',
  'invalid_leg',
  'invalid_itinerary',
  'invalid_continuation',
  'verified_route_required',
  'invalid_online',
  'invalid_schedule',
  'invalid_payer',
  'ride_quote_limit',
  'idempotency_conflict',
  'booking_not_eligible',
  'ride_already_requested',
  'no_active_tariff',
  'route_unavailable',
  'dispatch_unavailable',
  'quote_unavailable',
  'requote_required',
  // O17 stage 5: who rides and who pays (invites, family, companies, vouchers, invoices, fleets)
  'ride_invite_unavailable',
  'ride_invite_reprice',
  'ride_limit_exceeded',
  'ride_mandate_revoked',
  'ride_account_role_required',
  'ride_voucher_unavailable',
  'ride_approval_required',
  'ride_invoice_closed',
  'ride_invoice_contract_required',
  'ride_invoice_contract_frozen',
  'ride_invoice_program_frozen',
  'ride_invoice_credit_limit',
  'ride_invoice_period_order',
  'ride_invoice_no_payment',
  'ride_minor_unavailable',
  'ride_fleet_review_required',
  'ride_fleet_receiving_required',
  // O17 follow-up (DD118): account ownership transfer
  'ride_account_owner_required',
  'ride_transfer_target_invalid',
  'ride_transfer_dependents_open',
  // O17 stage 6: modalities (market catalog, assistance, reserve, shuttle seats, hourly blocks, intercity)
  'ride_modality_unavailable',
  'ride_assistance_unavailable',
  'ride_reserve_window',
  'ride_terminal_unavailable',
  'ride_seat_unavailable',
  'ride_block_unavailable',
  'ride_extension_unavailable',
  'ride_corridor_unavailable',
  'ride_class_required',
  'ride_capacity_changed',
  'route_measurement_locked',
  'ride_mode_frozen',
  'ride_seat_frozen',
  'ride_rebook_limit',
  'driver_unavailable',
  'ride_voucher_pending',
  'ride_dependent_in_trip',
  // O17 voucher release hold (DD124)
  'ride_voucher_on_hold',
  'ride_voucher_returned',
  // O17 operations registry (DD125)
  'ride_registry_evidence_required',
  'ride_registry_frozen',
  'ride_registry_duplicate',
  'ride_transit_connection_in_use',
  'ride_departure_not_ready',
  // O17 stage 6 rehearsal flows (PAR-603, 605, 607, 608, 609)
  'ride_taxi_fare_unavailable',
  'ride_taxi_permit_required',
  'ride_taxi_permit_expired',
  'ride_moto_clearance_missing',
  'ride_moto_clearance_expired',
  'ride_moto_vehicle_irregular',
  'ride_moto_helmet_missing',
  'ride_moto_area_not_permitted',
  'ride_moto_road_not_permitted',
  'ride_moto_roads_required',
  'ride_pool_unavailable',
  'ride_pool_price_above_cap',
  'ride_pool_walk_above_limit',
  'ride_pool_seats_full',
  'ride_pool_closed',
  'ride_pool_frozen',
  'ride_transit_unit_unavailable',
  'ride_transit_request_open',
  'ride_transit_request_closed',
  'ride_transit_request_expired',
  'ride_rental_requirement_unmet',
  'ride_rental_state_invalid',
  'ride_rental_deposit_invalid',
  'ride_rental_outside_pickup_window',
  'ride_av_outside_zone',
  'ride_av_outside_hours',
  'ride_av_conditions_unmet',
  'ride_av_confirmation_required',
  'ride_av_state_invalid',
  // O17 scoreboard (DD126)
  'o17_criteria_frozen',
  'o17_criterion_not_frozen',
  'o17_criterion_excluded',
  'o17_criterion_duplicate',
  'o17_pilot_draft_conflict',
  'o17_exclusion_reason_required',
  'o17_live_proof_required',
  'o17_live_reference_required',
  'o17_record_immutable',
  'o17_proof_before_freeze',
  'o17_live_deployment_required',
  // Release console of the live shift (20261128100701)
  'ride_activation_domain_unknown',
  'ride_activation_evidence_required',
  'ride_activation_switch_order',
  'ride_activation_needs_area',
  'ride_activation_needs_modality',
  'ride_activation_needs_finance',
  'ride_activation_not_operational',
  'ride_activation_not_found',
  'ride_activation_no_change',
  'ride_activation_pending_exists',
  'ride_activation_not_pending',
  'ride_activation_expired',
  'ride_activation_own_proposal',
  'ride_activation_stale',
  'ride_activation_proposer_inactive',
  'ride_activation_needs_safety',
  // Safety, staffing, PSP and methods domains (20261128100702, 20261128100703)
  'ride_activation_overlap',
  'ride_activation_staff_invalid',
  'ride_activation_needs_pilot',
  'ride_activation_method_unsupported',
  'ride_activation_needs_corridor',
  'ride_activation_wallet_conflict',
] as const;

export type DatabaseErrorCode = (typeof DATABASE_ERROR_CODES)[number];

/** Codes produced by the app itself, by Supabase Auth, PostgREST, Edge Functions or the network. */
export type ClientErrorCode =
  | 'backend_disabled'
  | 'not_authenticated'
  | 'session_expired'
  | 'permission_denied'
  | 'not_found'
  | 'duplicate'
  | 'invalid_reference'
  | 'invalid_input'
  | 'otp_invalid'
  | 'otp_disabled'
  | 'invalid_email'
  | 'invalid_phone'
  | 'sms_unavailable'
  | 'email_unavailable'
  | 'signup_disabled'
  | 'user_banned'
  | 'captcha_failed'
  | 'rate_limited'
  | 'active_bookings'
  | 'function_unavailable'
  | 'provider_unavailable'
  | 'provider_rate_limited'
  | 'provider_timeout'
  | 'not_configured'
  | 'pro_required'
  | 'profile_incomplete'
  | 'cpf_cnpj_required'
  | 'customer_document_missing'
  // Edge Functions (conflicts of payments, charges, subscriptions and onboarding)
  | 'already_paid'
  | 'booking_not_canceled'
  | 'booking_not_chargeable'
  | 'booking_not_payable'
  | 'quote_not_accepted'
  | 'platform_booking'
  | 'own_booking'
  | 'price_missing'
  | 'payment_in_progress'
  | 'provider_payment_account_missing'
  | 'payment_key_missing'
  | 'already_onboarded'
  | 'onboarding_in_progress'
  | 'already_subscribed'
  | 'no_subscription'
  | 'provider_not_approved'
  | 'onboarding_ambiguous'
  | 'payment_replace_failed'
  | 'trial_unavailable'
  | 'trial_requires_payment_account'
  | 'trial_document_mismatch'
  | 'trial_already_used'
  | 'auth_delete_failed'
  | 'timeout'
  | 'offline'
  | 'network'
  | 'server_error'
  | 'unknown';

export type ErrorCode = DatabaseErrorCode | ClientErrorCode;

/** VITE_STORE_BUILD names an app store (read here, not from config/features, to keep this file free of the data client). */
const inStoreBuild = (): boolean => ['android', 'ios'].includes((import.meta.env.VITE_STORE_BUILD ?? '').trim().toLowerCase());

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  report_limit: 'Você já fez muitas denúncias hoje. Tente de novo amanhã ou fale com o atendimento.',
  block_limit: 'Você chegou ao limite de bloqueios. Remova algum em Minha conta para bloquear outro.',
  waitlist_limit: 'Você já está em muitas listas de espera. Não é preciso entrar de novo.',
  // Database rules
  // The weekly limit comes from platform_settings, so the sentence does not state a number
  labor_lock:
    'Este atendimento passaria do limite semanal de dias com o mesmo profissional para esta família. A plataforma aplica esse limite porque a lei pode tratar a relação como emprego doméstico (LC 150/2015). Escolha outra semana ou outro profissional.',
  proposal_limit: 'Este pedido já recebeu o número máximo de propostas.',
  request_not_open: 'Este pedido não está mais aberto.',
  ride_financial_mismatch: 'Os valores confirmados pelo PSP divergem do trecho. A operação precisa de conciliação.',
  ride_financial_state: 'Confira os saldos e a situação deste trecho antes de registrar o evento.',
  ride_operation_conflict: 'Esta referência financeira já corresponde a outro lançamento. Confira a conciliação.',
  ride_reconciliation_required: 'Existe uma operação financeira incerta. Concilie a referência original antes de continuar.',
  ride_scope_expired: 'A autorização da região precisa cobrir toda a viagem. Consulte o plantão antes de seguir.',
  ride_service_changed: 'O atendimento mudou. Confirme o novo trajeto e peça outra cotação ao plantão.',
  ride_driver_expired: 'A habilitação do motorista ou do veículo vence antes da chegada prevista. Consulte o plantão.',
  ride_feature_disabled: 'Este recurso de corridas está desativado neste ambiente.',
  ride_external_app_unavailable: 'Este aplicativo não está mais na lista. Atualize a página e escolha outra opção.',
  driver_has_active_ride: 'Conclua ou resolva o trecho ativo antes de alterar o cadastro.',
  driver_ineligible: 'Confira a aprovação e a validade do cadastro de motorista.',
  driver_not_found: 'Cadastro de motorista não encontrado. Atualize a lista.',
  invalid_vehicle: 'Escolha uma das categorias de veículo disponíveis.',
  invalid_validity: 'Informe uma validade futura para a habilitação.',
  missing_driver_evidence: 'Faltam comprovantes válidos para aprovar este motorista.',
  invalid_ride_request: 'Confira os dados e solicite outra cotação.',
  invalid_leg: 'Confira a origem, o destino e o horário do trecho.',
  invalid_continuation: 'Escolha um próximo atendimento confirmado e uma rota que caiba entre os dois compromissos.',
  verified_route_required: 'O trecho precisa de pontos medidos e aprovados pela operação.',
  invalid_itinerary: 'Confira a sequência de trechos do itinerário.',
  invalid_online: 'Escolha uma opção de disponibilidade do motorista.',
  invalid_schedule: 'Escolha horários nos próximos 30 dias, com tempo suficiente entre os trechos.',
  invalid_payer: 'Escolha um pagador habilitado para cada trecho.',
  ride_quote_limit: 'O limite de cotações recentes foi atingido. Aguarde para tentar novamente.',
  idempotency_conflict: 'Esta tentativa já está ligada a outra operação. Atualize os dados antes de continuar.',
  booking_not_eligible: 'O atendimento não permite solicitar transporte nesta situação.',
  ride_already_requested: 'Este atendimento já tem uma solicitação de transporte. Consulte os trechos existentes.',
  no_active_tariff: 'Não há tarifa disponível para cotar este trajeto.',
  route_unavailable: 'Não há cobertura para os pontos escolhidos. Consulte outro trajeto.',
  dispatch_unavailable: 'A operação não está recebendo reservas para este trajeto.',
  quote_unavailable: 'Esta cotação perdeu a validade ou já foi decidida. Atualize suas cotações.',
  requote_required: 'As condições desta cotação mudaram. Solicite um novo preço antes de aceitar.',
  ride_invite_unavailable:
    'Este convite não está disponível para a sua conta: pode ter expirado, sido revogado ou respondido, ou ser de outro e-mail. Confira com qual e-mail você entrou ou peça um novo convite a quem enviou.',
  ride_invite_reprice:
    'O preço desta viagem passou do valor que quem convidou autorizou. Nada foi cobrado e a viagem não foi pedida. Peça a quem convidou uma nova cotação e um novo convite.',
  ride_limit_exceeded:
    'Esta corrida passa do limite combinado com quem paga: o limite do mês, o seu limite individual ou o valor máximo por corrida. Peça a quem paga para aumentar o limite ou cote no seu nome, em “Eu viajo e eu pago”.',
  ride_mandate_revoked:
    'Quem pagava suas corridas retirou a autorização, ou você saiu do grupo. Atualize a página e cote de novo no seu nome ou com outro pagador.',
  ride_account_role_required:
    'Seu papel nesta conta não permite esta ação, ou a conta não é sua. Peça a quem administra a conta para fazer isso ou para ajustar o seu papel.',
  ride_voucher_unavailable:
    'O voucher da empresa não cobre esta viagem: o programa pode estar pausado, fora da validade, sem saldo, ou não aceitar esta área, esta categoria ou este valor. Fale com quem gere o programa na empresa ou cote no seu nome.',
  ride_approval_required:
    'Esta viagem pela empresa precisa de uma autorização aprovada para este programa, este centro de custo e este horário. Peça a autorização em Empresa e cote de novo depois da aprovação.',
  ride_invoice_closed:
    'Esta fatura já foi fechada e não pode ser alterada. Para corrigir um valor, conteste o item: se aceito, o crédito entra na fatura seguinte.',
  ride_invoice_contract_required:
    'O contrato de cobrança da empresa precisa estar conferido e vigente. Programas sem vínculo prévio continuam como demonstrativo; o financeiro confere a situação.',
  ride_invoice_contract_frozen:
    'Este contrato já tem compromissos. Cliente, referências e prazo não podem mudar; use um novo contrato para futuros programas.',
  ride_invoice_program_frozen:
    'Este programa já concedeu vouchers e não pode trocar de contrato de cobrança. Crie outro programa para os próximos compromissos.',
  ride_invoice_credit_limit:
    'O limite de crédito aprovado da empresa não cobre este compromisso. O financeiro precisa conferir os recebimentos e o limite antes de continuar.',
  ride_invoice_period_order:
    'Prepare primeiro as competências anteriores deste contrato, incluindo as que têm crédito. Assim cada crédito é compensado uma única vez.',
  ride_invoice_no_payment:
    'Esta competência foi compensada por créditos e não tem pagamento a emitir.',
  ride_minor_unavailable:
    'A viagem de adolescente não está liberada para este trajeto: confira se o cadastro do dependente foi conferido e está na validade e se a origem e o destino aceitam a faixa etária. Se estiver tudo certo, escolha outro horário ou fale com o plantão.',
  ride_fleet_review_required:
    'Você dirige por uma frota e falta uma cessão aprovada, documentação válida ou autorização de recebimento da frota para esta corrida. Confira a situação em Frota e peça à operação que regularize o cadastro.',
  ride_fleet_receiving_required:
    'A frota precisa de autorização válida para receber nesta carteira e neste contrato. O pagamento preserva o beneficiário do compromisso. Peça ao financeiro que confira o recebimento; autorização de split não permite recebimento em dinheiro pelo motorista.',
  ride_account_owner_required:
    'Só quem é titular desta conta pode fazer isso. Peça a quem é titular para transferir a conta ou para mudar a administração.',
  ride_transfer_target_invalid:
    'A conta só pode ir para outra pessoa que esteja na administração e com o perfil ativo. Nomeie a pessoa para a administração e tente de novo.',
  ride_transfer_dependents_open:
    'Você é responsável por dependentes cadastrados neste grupo familiar, e essa responsabilidade não passa para outra pessoa. Retire os dependentes do grupo e tente transferir de novo.',
  ride_modality_unavailable:
    'Esta modalidade não está liberada para este trajeto e horário. Nada foi solicitado. Veja em Modalidades o que está aberto agora ou escolha outro horário.',
  ride_assistance_unavailable:
    'Não há veículo e motorista compatíveis com esta assistência neste trajeto e horário. Nenhuma cotação foi criada. Escolha outra janela ou fale com o plantão.',
  ride_reserve_window:
    'O horário pedido está fora da janela aceita para esta reserva. Escolha outro horário dentro do limite mostrado na reserva.',
  ride_terminal_unavailable:
    'Este terminal não tem ponto de embarque autorizado para esta reserva. Mantenha o terminal atual ou cancele e faça uma nova reserva.',
  ride_seat_unavailable:
    'Não há assentos suficientes nesta partida, ou a reserva do assento não pode mais mudar. Atualize a lista e escolha outra partida ou menos assentos.',
  ride_block_unavailable:
    'Este bloco de horas não está disponível para a área e o horário escolhidos. Escolha outro bloco, outra área ou outro início.',
  ride_extension_unavailable:
    'A extensão não pode ser aplicada agora: ela venceu, o trecho mudou ou não cabe na agenda do motorista. O bloco contratado continua valendo; proponha outra extensão se precisar.',
  ride_corridor_unavailable:
    'Não há corredor entre municípios autorizado para este trajeto e horário. Nenhuma cotação foi criada. Escolha outro corredor ou outro horário.',
  ride_class_required: 'Este trajeto medido pede uma classe de veículo. Escolha a classe antes de consultar o preço.',
  ride_capacity_changed:
    'A classe ou o veículo deixou de atender o que foi cotado. Atualize as corridas e peça uma nova cotação.',
  route_measurement_locked:
    'Este trajeto já tem uma cotação em andamento com outra classe. Decida essa cotação ou espere ela vencer antes de trocar a classe.',
  ride_mode_frozen: 'A modalidade desta cotação já foi registrada e não muda. Peça uma nova cotação para outra modalidade.',
  ride_seat_frozen: 'Esta partida já tem assentos reservados e não pode ser alterada assim. Cancele a partida ou atualize a lista.',
  ride_rebook_limit:
    'Esta reserva já chegou ao limite de remarcações da área. Você pode cancelar a reserva, sem manter o preço combinado, ou pedir uma nova cotação para outro horário.',
  driver_unavailable: 'Este trecho não cabe na sua agenda agora. Atualize as ofertas e escolha outro trecho.',
  ride_work_area_frozen:
    'Este bairro faz parte de um serviço ou plantão já assumido por um motorista. Aguarde a conclusão ou cancele o compromisso antes de mudar o bairro.',
  ride_voucher_pending:
    'Este trecho tem um voucher da empresa que ainda não foi usado. Confira o trecho em Corridas e use “Usar voucher”: a empresa paga a parte dela e só a diferença que você aceitou fica para pagar.',
  ride_voucher_on_hold:
    'O voucher da empresa deste trecho está aguardando a operação. Nada será cobrado de você enquanto isso; confira o trecho em Corridas mais tarde.',
  ride_voucher_returned:
    'O voucher deste trecho voltou para o programa da empresa. A tarifa agora é paga pelo caminho comum, em "Formas de pagamento do trecho".',
  ride_dependent_in_trip:
    'O dependente está em uma viagem que ainda não terminou. Confira a viagem em Corridas e retire o cadastro depois que ela terminar ou for cancelada.',
  ride_registry_evidence_required:
    'No ambiente real, um cadastro só é ligado com a referência da evidência conferida, que não seja de ensaio, e uma data de validade futura de no máximo 24 meses.',
  ride_registry_frozen:
    'Este cadastro já está em uso e não muda de área nem de código. Desligue este e crie um novo cadastro com os dados novos.',
  ride_registry_duplicate: 'Já existe um cadastro com estes dados. Atualize a lista e altere o cadastro existente.',
  ride_transit_connection_in_use:
    'Esta parada faz parte de uma conexão entre linhas. Remova a conexão no cadastro antes de mudar a área, o nome ou a ordem da parada. Depois confira e cadastre novamente a conexão.',
  ride_departure_not_ready:
    'A partida só é marcada como realizada com um motorista designado e em dia, depois de chegado o horário marcado.',
  ride_taxi_fare_unavailable: 'Não há regra tarifária de táxi admitida para este embarque e destino.',
  ride_taxi_permit_required: 'O motorista não tem permissão de táxi válida para este município.',
  ride_taxi_permit_expired: 'A permissão de táxi vence antes do fim da viagem.',
  ride_moto_clearance_missing: 'Nenhum condutor de moto liberado atende este trajeto agora.',
  ride_moto_clearance_expired: 'A liberação ou o seguro da moto vence antes do fim da viagem.',
  ride_moto_vehicle_irregular: 'A moto está com o veículo irregular e não pode levar passageiro.',
  ride_moto_helmet_missing: 'Não há capacete disponível para o passageiro.',
  ride_moto_area_not_permitted: 'O embarque ou o destino fica fora das áreas permitidas para moto.',
  ride_moto_road_not_permitted: 'Uma das vias informadas não é permitida para moto.',
  ride_moto_roads_required: 'Informe ao menos uma via do trajeto para a moto.',
  ride_pool_unavailable: 'Não há agrupamento de ensaio para este trajeto e horário.',
  ride_pool_price_above_cap: 'O preço compartilhado passa do limite que você informou.',
  ride_pool_walk_above_limit: 'A caminhada até o ponto passa do limite que você informou.',
  ride_pool_seats_full: 'Não há assentos suficientes para esse pedido.',
  ride_pool_closed: 'Esta proposta não está mais aberta. Confira a lista atualizada.',
  ride_pool_frozen: 'Este pedido não pode mais ser alterado.',
  ride_transit_unit_unavailable: 'O operador não tem unidade livre nesta área agora. Nenhum pedido foi criado.',
  ride_transit_request_open: 'Você já tem um pedido aberto deste tipo. Encerre ou cancele o anterior antes de pedir outro.',
  ride_transit_request_closed: 'Este pedido já foi encerrado e não aceita mais esta ação.',
  ride_transit_request_expired: 'O pedido venceu sem confirmação do operador. Faça um novo pedido se ainda precisar.',
  ride_rental_requirement_unmet: 'A exigência de habilitação desta oferta não foi atendida.',
  ride_rental_state_invalid: 'Esta etapa não cabe na situação atual da reserva. Atualize a lista.',
  ride_rental_deposit_invalid: 'O valor retido não pode passar da avaria registrada nem da caução.',
  ride_rental_outside_pickup_window: 'A indisponibilidade e a retirada só são registradas a partir de duas horas antes do início da locação.',
  ride_av_outside_zone: 'Origem ou destino fora da zona autorizada do parceiro. Você pode pedir uma corrida com motorista.',
  ride_av_outside_hours: 'Fora do horário autorizado da zona. Você pode pedir uma corrida com motorista.',
  ride_av_conditions_unmet: 'A zona está suspensa por uma condição de operação (por exemplo, chuva forte). Você pode pedir uma corrida com motorista.',
  ride_av_confirmation_required: 'Para confirmar, marque que entende que o veículo não tem motorista a bordo.',
  ride_av_state_invalid: 'Esta etapa não cabe na situação atual da viagem. Atualize a lista.',
  o17_criteria_frozen:
    'O denominador desta jornada já foi congelado: nenhum critério entra, muda ou sai. Só a exclusão por inaplicabilidade, com motivo, continua possível.',
  o17_criterion_not_frozen: 'Congele o denominador da jornada antes de registrar a prova externa deste critério.',
  o17_criterion_excluded: 'Este critério foi excluído por inaplicabilidade e não recebe nova exclusão, prova ou disponibilidade.',
  o17_criterion_duplicate: 'Já existe um critério com este ID, subcapacidade e recorte. Altere o critério existente.',
  o17_pilot_draft_conflict: 'Revise os critérios existentes desta jornada no formulário de critério local antes de preparar os 25 do piloto.',
  o17_exclusion_reason_required: 'Informe o motivo da inaplicabilidade, com 4 a 300 caracteres, para excluir o critério.',
  o17_live_proof_required: 'A disponibilidade comercial só é registrada depois de uma prova do ambiente real para este critério.',
  o17_live_reference_required: 'Uma prova do ambiente real precisa da referência de um documento que não seja de ensaio.',
  o17_record_immutable: 'Este registro do placar não pode ser alterado nem apagado.',
  o17_proof_before_freeze:
    'A data da prova não pode ser anterior ao congelamento do denominador da jornada. Confira a data do documento.',
  o17_live_deployment_required:
    'Esta implantação é de ensaio: a prova do ambiente real só é registrada na implantação real.',
  ride_activation_domain_unknown:
    'Este tipo de registro não faz parte da liberação do turno.',
  ride_activation_evidence_required:
    'No ambiente real, a proposta precisa da referência de uma evidência arquivada que não seja de ensaio, fictícia ou de teste, e de uma validade futura de no máximo 24 meses.',
  ride_activation_switch_order:
    'As chaves ligam em ordem: módulo, cotação, despacho e cobrança. Despacho e cobrança da área só ligam com a cotação.',
  ride_activation_needs_area:
    'Falta uma área real com validade em dia e com a mesma chave ligada.',
  ride_activation_needs_modality:
    'Falta autorizar o carro econômico na praça antes de ligar a cotação real.',
  ride_activation_needs_finance:
    'Falta a liberação financeira ligada e em dia antes de ligar a cobrança real.',
  ride_activation_not_operational:
    'Esta modalidade não tem fluxo operacional e não pode ser autorizada.',
  ride_activation_not_found:
    'Registro não encontrado. Atualize a página.',
  ride_activation_no_change:
    'A proposta é igual à situação atual. Nada muda.',
  ride_activation_pending_exists:
    'Já existe uma proposta pendente para este registro. Decida ou retire a proposta antes de enviar outra.',
  ride_activation_not_pending:
    'Esta proposta já foi decidida, retirada ou venceu. Atualize a página.',
  ride_activation_expired:
    'Esta proposta venceu depois de 72 horas e não pode mais ser aprovada. Envie uma nova proposta.',
  ride_activation_own_proposal:
    'Quem fez a proposta não pode decidi-la. Outro administrador financeiro ativo precisa aprovar ou rejeitar.',
  ride_activation_stale:
    'A situação mudou desde a proposta. Rejeite esta proposta e envie uma nova sobre a situação atual.',
  ride_activation_proposer_inactive:
    'Quem fez a proposta deixou de ser administrador financeiro ativo. A proposta foi retirada; envie uma nova se ainda for preciso.',
  ride_activation_needs_safety:
    'Falta uma apólice real em vigor nos dois sentidos entre áreas reais com cotação antes de ligar a cotação real.',
  ride_activation_overlap: 'Já existe outra apólice nesse sentido do corredor com período sobreposto.',
  ride_activation_staff_invalid: 'Titular e suplente precisam ser dois administradores diferentes, com perfil ativo.',
  ride_activation_needs_pilot: 'A escala precisa de um piloto aprovado, não congelado, que cubra o período.',
  ride_activation_method_unsupported:
    'Só o Pix pode ser liberado no ambiente real por este console. Cartão e os demais meios seguem desligados.',
  ride_activation_needs_corridor: 'O sentido do corredor precisa estar em vigor no PSP durante toda a validade proposta.',
  ride_activation_wallet_conflict: 'A carteira da plataforma não pode ser a carteira de um motorista.',
  invalid_ride_transition: 'Esta ação não se aplica ao estado atual do trecho. Atualize as corridas.',
  outside_waiting_area: 'A posição informada está fora da área autorizada de espera do terminal.',
  offer_unavailable: 'A oferta de viagem já foi atendida ou está indisponível. Atualize as ofertas.',
  previous_leg_open: 'Conclua ou resolva o trecho anterior antes de iniciar este.',
  invalid_ride_evidence: 'Confira a referência da ocorrência e o horário confirmado do embarque ou da conclusão.',
  ride_pin_required: 'Confirme o PIN do passageiro antes de embarcar.',
  ride_pin_unavailable: 'O código só fica disponível com um motorista atribuído antes do embarque.',
  ride_pin_wait: 'Aguarde antes de gerar outro PIN.',
  ride_identity_verification_required: 'Confirme seu e-mail ou telefone ou procure o plantão para verificar sua identidade.',
  ride_recording_notice_required: 'Os dois participantes precisam confirmar o aviso de gravação.',
  ride_media_disabled: 'O anexo está indisponível para esta ocorrência.',
  ride_assistance_requote: 'A assistência precisa de um motorista e veículo habilitados até o fim do trecho. Consulte o plantão ou solicite nova cotação.',
  ride_already_rated: 'Sua avaliação definitiva deste trecho já foi registrada.',
  ride_pair_unavailable: 'Esta combinação não está disponível para o trecho.',
  ride_urgent_support_overdue: 'O plantão prioriza uma ocorrência urgente. Novos despachos estão pausados.',
  ride_support_closed: 'Outro operador já encerrou esta ocorrência. Atualize a fila para consultar o resultado.',
  ride_support_off_duty: 'A ação exige um plantão vigente. Consulte a escala atual.',
  ride_support_claimed: 'Outro operador já assumiu o atendimento. Atualize a fila para ver a atribuição.',
  ride_support_not_owner: 'Assuma este atendimento antes de encerrá-lo.',
  ride_support_unstaffed: 'A equipe ainda não tem cobertura de atendimento para todo este trecho. Escolha outra janela ou peça ajuda.',
  ride_resolution_proof_required: 'Registre a evidência do embarque ou da conclusão antes de resolver o trecho.',
  benefit_unavailable: 'O benefício está indisponível para este valor, trecho ou período.',
  share_code_unavailable: 'O código de divisão venceu ou pertence a uma conta indisponível.',
  ride_order_reapproval_required: 'A alteração exige uma nova cotação e o aceite dos pagadores. Consulte a operação para conciliar as parcelas abertas.',
  ride_psp_review: 'A operação precisa conferir a cobrança deste trecho.',
  ride_psp_unknown: 'O Asaas ainda não confirmou a situação da cobrança. Consulte novamente para reconciliar.',
  service_commission_only: 'O modelo vigente para esta ocupação usa comissão de serviço. Confira as condições na sua conta.',
  service_split_review: 'Esta cobrança aguarda conferência do repasse. Entre em contato com o suporte.',
  service_split_method: 'Escolha Pix, boleto ou cartão para calcular o repasse do serviço.',
  service_split_unavailable: 'Esta forma de pagamento não cobre o repasse do serviço. Escolha outra forma.',
  not_allowed: 'Você não tem permissão para fazer isso.',
  invalid_transition: 'Esta mudança de situação não é permitida agora. Atualize a página e tente de novo.',
  slot_unavailable: 'Este horário não está mais livre. Escolha outro horário.',
  booking_period_changed: 'O horário deste atendimento mudou. Atualize a agenda antes de confirmar.',
  booking_reschedule_busy: 'O atendimento está sendo processado. Tente confirmar a mudança em instantes.',
  booking_reschedule_linked: 'Este atendimento já tem cobrança ou transporte vinculado. Confira as condições com o suporte.',
  registry_required: 'Esta profissão exige o número de registro no conselho para continuar.',
  documents_missing: 'Faltam documentos obrigatórios para enviar o cadastro para análise.',
  review_not_allowed: 'A avaliação só pode ser feita depois de um atendimento concluído e pago pelo app.',
  quote_expired: 'Este orçamento passou da validade ou já foi respondido.',
  quote_total_changed:
    'O valor deste orçamento mudou depois que você abriu a página. Atualize a página e confira o novo valor antes de aceitar.',
  unit_not_allowed: 'Esta unidade de preço não é permitida para esta ocupação.',
  quote_items_invalid:
    'Confira os itens do orçamento: cada item precisa de descrição de até 500 caracteres, quantidade maior que zero e preço unitário.',
  slug_taken: 'Este endereço de página já está em uso. Escolha outro.',
  checkin_window: 'Fora do horário de registro. O registro vale de 2 horas antes a 2 horas depois do horário previsto.',
  // The same code covers three rules: open requests of the client, its requests to one provider
  // (a cancelled one counts for 24 hours), and the open requests the provider already holds.
  booking_limit:
    'Você não pode enviar outro pedido agora: há muitos pedidos abertos seus ou deste profissional, e pedidos cancelados com ele contam por 24 horas. Aguarde as respostas ou escolha outro profissional.',
  request_limit: 'Você já tem 5 pedidos abertos. Aguarde uma resposta ou o vencimento de um deles para criar outro.',
  availability_limit: 'Você já tem o máximo de 50 janelas de horário. Remova alguma antes de adicionar outra.',
  availability_overlap: 'Este horário se sobrepõe a outro do mesmo dia da semana. Ajuste o início ou o término.',
  offer_limit:
    'Este plantão já tem o número máximo de cuidadores convidados, ou a casa já enviou o máximo de convites nas últimas 24 horas. Para convidar mais, crie outro plantão ou tente de novo depois.',
  shift_too_long: 'Um plantão pode durar no máximo 60 dias corridos. Para um período maior, crie um plantão para cada trecho.',
  offer_declined: 'Este cuidador recusou este plantão e não pode ser convidado de novo.',
  household_has_shifts:
    'Esta casa tem plantões e não pode ser apagada. Se não vai mais usar a casa, basta não criar novos plantões nela.',
  client_has_history: 'Este cliente tem atendimentos ou orçamentos e não pode ser apagado da lista. O histórico precisa ficar.',
  cpf_cnpj_invalid: 'CPF ou CNPJ inválido. Confira os números.',
  quote_daily_limit: 'Você já criou o máximo de 30 orçamentos hoje. O limite renova à meia-noite, no horário de Brasília.',
  data_request_limit: 'Você já tem solicitações pendentes deste tipo. Aguarde a resolução antes de pedir outra.',
  request_daily_limit:
    'Você já criou o máximo de 20 pedidos hoje, e pedidos cancelados também contam. O limite renova à meia-noite, no horário de Brasília.',
  consent_daily_limit:
    'Você já registrou o máximo de 20 consentimentos desta finalidade hoje. O limite renova à meia-noite, no horário de Brasília.',
  storage_not_empty:
    'Ainda há arquivos enviados na sua conta. Tente excluir a conta de novo; se o erro continuar, fale com o suporte.',
  // The monthly allowance comes from platform_settings, so the sentence does not state a number
  // A store build does not point to the paid plan (the stores forbid steering to another way of paying)
  get free_proposal_limit() {
    return inStoreBuild()
      ? 'Você usou as propostas grátis deste mês. As grátis voltam no mês que vem.'
      : 'Você usou as propostas grátis deste mês. No plano Pro (menu Assinatura) as propostas são ilimitadas; as grátis voltam no mês que vem.';
  },
  // App, auth, data access and network
  backend_disabled: 'Esta função ainda não está disponível nesta versão do app.',
  not_authenticated: 'Entre na sua conta para continuar.',
  session_expired: 'Sua sessão expirou. Entre de novo para continuar.',
  permission_denied: 'Você não tem permissão para acessar ou alterar estes dados.',
  not_found: 'Não encontramos o que você procurou.',
  duplicate: 'Este registro já existe.',
  invalid_reference: 'Um dos itens escolhidos não existe mais. Atualize a página e tente de novo.',
  invalid_input: 'Confira os dados informados e tente de novo.',
  otp_invalid: 'Código incorreto ou vencido. Confira o código ou peça um novo.',
  otp_disabled: 'O login por código não está habilitado. Fale com o suporte.',
  invalid_email: 'Confira o e-mail informado.',
  invalid_phone: 'Confira o número de telefone informado, com DDD.',
  sms_unavailable: 'O envio de código por SMS não está disponível agora. Tente entrar pelo e-mail.',
  email_unavailable: 'O envio de código por e-mail não está disponível agora. Tente entrar pelo celular.',
  signup_disabled: 'Novos cadastros estão fechados no momento.',
  user_banned: 'Esta conta está bloqueada. Fale com o suporte.',
  captcha_failed: 'Não foi possível confirmar que você não é um robô. Tente de novo.',
  rate_limited: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.',
  active_bookings: 'Você tem atendimento pago, em andamento ou em contestação. Conclua ou resolva antes de excluir a conta.',
  function_unavailable: 'Este serviço está indisponível no momento. Tente mais tarde.',
  provider_unavailable: 'A busca online está indisponível agora.',
  provider_rate_limited: 'A busca online está sobrecarregada. Tente de novo em alguns minutos.',
  provider_timeout: 'A busca online demorou para responder. Tente de novo.',
  not_configured: 'Este recurso depende de configuração no servidor e ainda não está disponível.',
  pro_required: 'Este recurso faz parte do plano Pro.',
  profile_incomplete: 'Complete seu nome em Minha conta antes de continuar.',
  cpf_cnpj_required: 'Informe o CPF ou CNPJ para continuar.',
  customer_document_missing: 'Cadastre o CPF ou CNPJ do cliente no CRM antes de cobrar.',
  already_paid: 'Este item já foi pago. Não é possível cobrar de novo.',
  booking_not_canceled: 'A cobrança só é cancelada depois que o atendimento é cancelado.',
  booking_not_chargeable: 'Este atendimento não pode ser cobrado na situação atual.',
  booking_not_payable: 'Só atendimentos aceitos pelo profissional podem ser pagos.',
  quote_not_accepted: 'Só orçamentos aceitos pelo cliente podem ser cobrados.',
  platform_booking: 'Atendimentos vindos da plataforma são pagos pelo cliente no app.',
  own_booking: 'Este atendimento é cobrado pelo próprio profissional.',
  price_missing: 'O valor ainda não está definido. Confira o preço antes de continuar.',
  payment_in_progress: 'Já existe um pagamento em andamento para este item.',
  provider_payment_account_missing: 'O recebimento pelo Asaas ainda não foi ativado para este profissional.',
  payment_key_missing:
    'A conta de recebimento foi criada, mas a chave de cobrança não foi guardada. Fale com o suporte para concluir a ativação.',
  already_onboarded: 'O recebimento já está ativado para esta conta.',
  onboarding_in_progress: 'A ativação do recebimento já está em andamento. Aguarde alguns instantes e atualize a página.',
  already_subscribed: 'Já existe uma assinatura Pro para esta conta.',
  no_subscription: 'Não há assinatura Pro ativa para cancelar.',
  provider_not_approved: 'Esta conta ainda não está aprovada para cobranças e assinaturas. Aguarde a análise do cadastro.',
  onboarding_ambiguous: 'Há mais de uma conta de recebimento para este documento. Fale com o suporte para concluir a ativação.',
  payment_replace_failed:
    'Não foi possível trocar a forma de pagamento agora. A cobrança anterior continua em aberto; tente de novo.',
  trial_unavailable: 'O teste grátis está indisponível no momento.',
  trial_requires_payment_account:
    'Para o teste grátis, o recebimento precisa estar ativado com o seu CPF. Conclua o cadastro de recebimento ou, se já o fez antes, fale com o suporte.',
  trial_document_mismatch: 'Para o teste grátis, informe o CPF do seu cadastro de recebimento.',
  trial_already_used: 'Este CPF já usou o teste grátis.',
  auth_delete_failed:
    'Seus dados pessoais foram anonimizados, mas o login não pôde ser removido. Tente excluir de novo ou fale com o suporte.',
  timeout: 'O servidor demorou para responder. Tente de novo.',
  offline: 'Você está sem conexão com a internet.',
  network: 'Não foi possível falar com o servidor. Confira sua conexão e tente de novo.',
  server_error: 'Erro no servidor. Tente de novo em alguns minutos.',
  unknown: 'Algo deu errado. Tente de novo.',
};

/**
 * The sentence for a refused acceptance (a proposal, a shift offer), whatever the rule behind the refusal. It does not
 * say which rule it was or what was compared, so no contact or record of the other side is revealed.
 */
export const ACCEPT_REFUSED_MESSAGE = 'Não é possível aceitar este pedido agora. Fale com a equipe do WorkEasy.';

const KNOWN_CODES = new Set<string>(Object.keys(ERROR_MESSAGES));

export const isErrorCode = (value: unknown): value is ErrorCode =>
  typeof value === 'string' && KNOWN_CODES.has(value);

export class AppError extends Error {
  readonly code: ErrorCode;
  /** Original error text, for logs only; never shown to the user. */
  readonly detail?: string;

  constructor(code: ErrorCode, options: { cause?: unknown; detail?: string; message?: string } = {}) {
    super(options.message ?? ERROR_MESSAGES[code], { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.detail = options.detail;
  }
}

// Postgres SQLSTATE and PostgREST codes
const SQLSTATE_CODES: Record<string, ErrorCode> = {
  '23505': 'duplicate',
  '23503': 'invalid_reference',
  '23514': 'invalid_input',
  '23502': 'invalid_input',
  '22P02': 'invalid_input',
  '22001': 'invalid_input',
  '22007': 'invalid_input',
  '22008': 'invalid_input',
  '23P01': 'slot_unavailable', // exclusion constraint: overlapping booking or shift
  '42501': 'permission_denied', // also raised by RLS on insert/update
  '57014': 'timeout',
  PGRST116: 'not_found', // .single() returned no row
  PGRST301: 'session_expired',
  PGRST303: 'session_expired',
};

// Supabase Auth error codes (auth-js ErrorCode)
const AUTH_CODES: Record<string, ErrorCode> = {
  otp_expired: 'otp_invalid',
  otp_disabled: 'otp_disabled',
  invalid_credentials: 'otp_invalid',
  email_address_invalid: 'invalid_email',
  email_address_not_authorized: 'invalid_email',
  validation_failed: 'invalid_input',
  phone_provider_disabled: 'sms_unavailable',
  sms_send_failed: 'sms_unavailable',
  email_provider_disabled: 'email_unavailable',
  signup_disabled: 'signup_disabled',
  user_banned: 'user_banned',
  captcha_failed: 'captcha_failed',
  over_request_rate_limit: 'rate_limited',
  over_email_send_rate_limit: 'rate_limited',
  over_sms_send_rate_limit: 'rate_limited',
  session_expired: 'session_expired',
  session_not_found: 'session_expired',
  refresh_token_not_found: 'session_expired',
  refresh_token_already_used: 'session_expired',
  bad_jwt: 'session_expired',
  no_authorization: 'not_authenticated',
  user_not_found: 'not_found',
  request_timeout: 'timeout',
  hook_timeout: 'timeout',
  hook_timeout_after_retry: 'timeout',
};

// Codes our Edge Functions send in { ok: false, error: { code, message } }
// (supabase/functions/_shared/http.ts) that are not codes of this file.
const FUNCTION_CODES: Record<string, ErrorCode> = {
  unauthorized: 'not_authenticated',
  invalid_token: 'not_authenticated',
  confirmation_required: 'invalid_input',
  invalid_json: 'invalid_input',
  feature_disabled: 'backend_disabled',
  assist_declined: 'invalid_input',
  upstream_error: 'function_unavailable',
  assist_unavailable: 'function_unavailable',
  assist_sources_changed: 'function_unavailable',
  assist_busy: 'function_unavailable',
  upstream_timeout: 'timeout',
  assist_timeout: 'timeout',
  internal: 'server_error',
  invalid_response: 'server_error',
  method_not_allowed: 'server_error',
  assist_rate_limited: 'rate_limited',
  assist_consent_required: 'not_allowed',
  payload_too_large: 'invalid_input',
  active_bookings: 'active_bookings',
};

/** A code sent by an Edge Function → ours, or undefined when unknown (the HTTP status decides then). */
const functionCode = (code: string): ErrorCode | undefined => {
  if (isErrorCode(code)) return code;
  if (FUNCTION_CODES[code]) return FUNCTION_CODES[code];
  if (code.endsWith('_not_configured')) return 'not_configured';
  return databaseCode(code);
};

const statusCode = (status: number): ErrorCode => {
  if (status === 401) return 'not_authenticated';
  if (status === 403) return 'permission_denied';
  if (status === 404) return 'not_found';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 409) return 'duplicate';
  if (status === 422 || status === 400) return 'invalid_input';
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'function_unavailable';
  if (status >= 500) return 'server_error';
  return 'unknown';
};

/**
 * Database rules raise their code as the message ("labor_lock"), sometimes
 * followed by detail ("labor_lock: 3 days"). Match only at the start, as a whole word.
 */
const databaseCode = (message: unknown): DatabaseErrorCode | undefined => {
  if (typeof message !== 'string') return undefined;
  const head = message.trim().match(/^[a-z_]+/)?.[0];
  return (DATABASE_ERROR_CODES as readonly string[]).includes(head ?? '') ? (head as DatabaseErrorCode) : undefined;
};

/**
 * Generic refusals that functions of the database raise with exactly the meaning the client code
 * already has ("confira os dados", "aguarde", "não encontrado"). Only for P0001 and only when the
 * whole message is the code, so a sentence that merely starts with one of these words is not read as it.
 */
const GENERIC_DATABASE_CODES = ['invalid_input', 'rate_limited', 'not_found'] as const;

const NETWORK_MESSAGE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_network|err_internet_disconnected/i;

const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

const detailOf = (err: unknown): string | undefined => {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return typeof err === 'string' ? err : undefined;
};

const codeOf = (err: unknown): ErrorCode => {
  if (typeof err === 'string') return databaseCode(err) ?? (isErrorCode(err) ? err : 'unknown');
  if (!err || typeof err !== 'object') return 'unknown';

  const e = err as { name?: unknown; code?: unknown; message?: unknown; status?: unknown; error?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';

  // Our own Edge Functions answer { ok: false, error: { code, message, details? } }
  if (e.error && typeof e.error === 'object') {
    const bodyCode = (e.error as { code?: unknown }).code;
    const fromBody = typeof bodyCode === 'string' ? functionCode(bodyCode) : undefined;
    if (fromBody) return fromBody;
  }

  // Rules raised by the database: errcode P0001 (raise exception) with the code as message
  const rule = databaseCode(e.message);
  if (rule) return rule;
  // The database also raises a few generic codes that the app already has a sentence for
  if (e.code === 'P0001' && typeof e.message === 'string') {
    const head = e.message.trim().match(/^[a-z_]+$/)?.[0];
    if (head && (GENERIC_DATABASE_CODES as readonly string[]).includes(head)) return head as ErrorCode;
  }

  if (typeof e.code === 'string') {
    if (SQLSTATE_CODES[e.code]) return SQLSTATE_CODES[e.code];
    if (AUTH_CODES[e.code]) return AUTH_CODES[e.code];
    if (isErrorCode(e.code)) return e.code;
  }

  if (name === 'FunctionsFetchError' || name === 'AuthRetryableFetchError') return isOffline() ? 'offline' : 'network';
  if (name === 'FunctionsRelayError') return 'function_unavailable';
  if (name === 'AbortError' || name === 'TimeoutError') return 'timeout';
  if (typeof e.message === 'string' && NETWORK_MESSAGE.test(e.message)) return isOffline() ? 'offline' : 'network';
  if (name === 'AuthSessionMissingError') return 'not_authenticated';

  if (typeof e.status === 'number' && e.status >= 400) return statusCode(e.status);
  return 'unknown';
};

/** Converts anything thrown or returned as `error` by Supabase into an AppError. */
export const toAppError = (err: unknown): AppError => {
  if (err instanceof AppError) return err;
  return new AppError(codeOf(err), { cause: err, detail: detailOf(err) });
};

/**
 * Edge Function failures carry the HTTP response in `context`; its JSON body
 * ({ ok: false, error }) holds our code. Reading it is async, so services call this.
 */
export const toAppErrorAsync = async (err: unknown): Promise<AppError> => {
  if (err instanceof AppError) {
    // Converted before its HTTP response was read (code unknown): look at what caused it
    if (err.code !== 'unknown' || !err.cause) return err;
    const inner = await toAppErrorAsync(err.cause);
    return inner.code === 'unknown' ? err : inner;
  }
  const context = (err as { context?: unknown } | null)?.context;
  // A timeout in FunctionsClient arrives as an AbortError wrapped by FunctionsFetchError.
  if ((err as { name?: unknown } | null)?.name === 'FunctionsFetchError' &&
      context && typeof context === 'object' && 'name' in context &&
      (context.name === 'AbortError' || context.name === 'TimeoutError'))
    return new AppError('timeout', { cause: err });
  if (context && typeof (context as Response).json === 'function') {
    const response = context as Response;
    try {
      const body: unknown = await response.clone().json();
      const code = codeOf(body);
      if (code !== 'unknown') return new AppError(code, { cause: err, detail: detailOf(err) });
    } catch {
      // Body is not JSON: fall back to the HTTP status
    }
    if (typeof response.status === 'number') return new AppError(statusCode(response.status), { cause: err, detail: detailOf(err) });
  }
  return toAppError(err);
};

/** The sentence to show for any error. */
export const errorMessage = (err: unknown): string => toAppError(err).message;
