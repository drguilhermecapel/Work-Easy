import type { ErrorCode } from '../../lib/errors';

// What each error code says to the person: what happened and what to do, in plain pt-BR (docs/arquitetura/textos.md).
// The action button of each code is ERROR_ACTIONS in lib/errors.ts. Codes only an operator or a hidden product sees are
// listed in OPERATOR_ERROR_CODES and HIDDEN_PRODUCT_ERROR_CODES and are not held to the plain-language rules yet.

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
  ride_service_changed: 'O atendimento mudou. Confira o novo trajeto e peça um novo preço.',
  ride_driver_expired: 'A habilitação do motorista ou do veículo vence antes da chegada prevista. Consulte o plantão.',
  ride_feature_disabled: 'As corridas do WorkEasy ainda não começaram aqui. Volte mais tarde.',
  ride_external_app_unavailable: 'Este aplicativo não está mais na lista. Atualize a página e escolha outra opção.',
  driver_has_active_ride: 'Termine a corrida em andamento antes de mudar o cadastro.',
  driver_ineligible: 'Confira a aprovação e a validade do cadastro de motorista.',
  driver_not_found: 'Cadastro de motorista não encontrado. Atualize a lista.',
  invalid_vehicle: 'Escolha uma das categorias de veículo disponíveis.',
  invalid_validity: 'Informe uma validade futura para a habilitação.',
  missing_driver_evidence: 'Faltam comprovantes válidos para aprovar este motorista.',
  invalid_ride_request: 'Confira os dados e peça um novo preço.',
  invalid_leg: 'Confira a origem, o destino e o horário da viagem.',
  invalid_continuation: 'Escolha um próximo atendimento confirmado e uma rota que caiba entre os dois.',
  verified_route_required: 'O trecho precisa de pontos medidos e aprovados pela operação.',
  invalid_itinerary: 'Confira a ordem das viagens.',
  invalid_online: 'Escolha uma opção de disponibilidade do motorista.',
  invalid_schedule: 'Escolha horários nos próximos 30 dias, com tempo entre uma viagem e outra.',
  invalid_payer: 'Escolha quem paga cada viagem.',
  ride_quote_limit: 'Você pediu muitos preços seguidos. Espere alguns minutos e tente de novo.',
  idempotency_conflict: 'Esta tentativa já está ligada a outra operação. Atualize os dados antes de continuar.',
  booking_not_eligible: 'O atendimento não permite solicitar transporte nesta situação.',
  ride_payment_pending: 'Você tem um Pix em aberto da última corrida. Pague em Corridas para pedir outra.',
  ride_already_requested: 'Este atendimento já tem uma corrida pedida. Confira em Corridas.',
  ride_notice_required: 'Leia e aceite o aviso da corrida para pedir.',
  no_active_tariff: 'Não há tarifa disponível para cotar este trajeto.',
  route_unavailable: 'Não há cobertura para os pontos escolhidos. Consulte outro trajeto.',
  dispatch_unavailable: 'A operação não está recebendo reservas para este trajeto.',
  quote_unavailable: 'Este preço venceu ou já foi usado. Atualize a página e peça outro.',
  requote_required: 'O preço mudou. Peça um novo preço antes de confirmar.',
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
  ride_capacity_changed: 'O carro escolhido não está mais disponível. Atualize a página e peça um novo preço.',
  route_measurement_locked: 'Já existe um preço em aberto com outro carro. Decida esse preço ou espere vencer antes de trocar.',
  ride_mode_frozen: 'Este preço já foi registrado e não muda. Peça um novo preço para outra opção.',
  ride_seat_frozen: 'Esta partida já tem assentos reservados e não pode ser alterada assim. Cancele a partida ou atualize a lista.',
  ride_rebook_limit:
    'Esta reserva já chegou ao limite de remarcações da área. Você pode cancelar a reserva, sem manter o preço combinado, ou pedir uma nova cotação para outro horário.',
  driver_unavailable: 'Esta corrida não cabe na sua agenda agora. Atualize as ofertas e escolha outra.',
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
    'No ambiente real, informe a evidência conferida, que não seja de ensaio, e uma validade de até 24 meses.',
  ride_registry_frozen:
    'Este cadastro já está em uso e não muda de área nem de código. Desligue este e crie um novo cadastro com os dados novos.',
  ride_registry_duplicate: 'Já existe um cadastro com estes dados. Atualize a lista e altere o cadastro existente.',
  ride_transit_connection_in_use:
    'Esta parada faz parte de uma conexão entre linhas. Remova a conexão, mude a parada e cadastre a conexão de novo.',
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
    'O denominador desta jornada já foi congelado. Só a exclusão por inaplicabilidade, com motivo, continua possível.',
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
    'No ambiente real, informe uma evidência arquivada, que não seja de ensaio, e uma validade de até 24 meses.',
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
  ride_tariff_too_soon:
    'O preço novo precisa começar pelo menos 10 minutos à frente. Escolha outro horário.',
  ride_tariff_date_taken:
    'Já existe um preço marcado para esse horário. Escolha outro horário.',
  ride_tariff_started:
    'Este preço já está valendo e não pode ser cancelado. Proponha um preço novo.',
  ride_no_show_unavailable:
    'Não dá para encerrar por ausência nesta corrida. Use "Cancelar esta corrida" ou fale com a ajuda.',
  ride_no_show_too_soon:
    'O tempo de espera ainda não acabou. Espere mais um pouco e tente de novo.',
  ride_no_show_far:
    'Não confirmamos que você está no ponto de embarque. Ligue a localização, chegue mais perto e tente de novo.',
  ride_activation_proposer_inactive:
    'A proposta foi retirada: quem a fez não é mais administrador financeiro ativo. Envie uma nova, se preciso.',
  ride_activation_needs_safety:
    'Falta uma apólice real em vigor nos dois sentidos antes de ligar a cotação real.',
  ride_activation_overlap: 'Já existe outra apólice nesse sentido do corredor com período sobreposto.',
  ride_activation_staff_invalid: 'Titular e suplente precisam ser dois administradores diferentes, com perfil ativo.',
  ride_activation_needs_pilot: 'A escala precisa de um piloto aprovado, não congelado, que cubra o período.',
  ride_activation_method_unsupported:
    'Só o Pix pode ser liberado no ambiente real por este console. Cartão e os demais meios seguem desligados.',
  ride_activation_needs_corridor: 'O sentido do corredor precisa estar em vigor no PSP durante toda a validade proposta.',
  ride_activation_wallet_conflict: 'A carteira da plataforma não pode ser a carteira de um motorista.',
  invalid_ride_transition: 'Esta ação não vale mais para esta corrida. Atualize a página.',
  outside_waiting_area: 'A posição informada está fora da área autorizada de espera do terminal.',
  offer_unavailable: 'A oferta de viagem já foi atendida ou está indisponível. Atualize as ofertas.',
  previous_leg_open: 'Termine a viagem anterior antes de começar esta.',
  invalid_ride_evidence: 'Confira a referência da ocorrência e o horário confirmado do embarque ou da conclusão.',
  ride_pin_required: 'Confirme o código do passageiro antes do embarque.',
  ride_pin_unavailable: 'O código só fica disponível com um motorista atribuído antes do embarque.',
  ride_pin_wait: 'Aguarde um pouco antes de gerar outro código.',
  ride_identity_verification_required: 'Confirme seu e-mail ou telefone ou procure o plantão para verificar sua identidade.',
  ride_recording_notice_required: 'Os dois participantes precisam confirmar o aviso de gravação.',
  ride_media_disabled: 'O anexo está indisponível para esta ocorrência.',
  ride_assistance_requote: 'A assistência precisa de um motorista e veículo habilitados até o fim do trecho. Consulte o plantão ou solicite nova cotação.',
  ride_already_rated: 'Você já avaliou esta viagem.',
  ride_pair_unavailable: 'Esta combinação não está disponível para o trecho.',
  ride_urgent_support_overdue: 'O plantão prioriza uma ocorrência urgente. Novos despachos estão pausados.',
  ride_support_closed: 'Outro operador já encerrou esta ocorrência. Atualize a fila para consultar o resultado.',
  ride_support_off_duty: 'A ação exige um plantão vigente. Consulte a escala atual.',
  ride_support_claimed: 'Outro operador já assumiu o atendimento. Atualize a fila para ver a atribuição.',
  ride_support_not_owner: 'Assuma este atendimento antes de encerrá-lo.',
  ride_support_unstaffed: 'A equipe não tem atendimento para todo esse horário. Escolha outro horário ou peça ajuda.',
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
  price_changed: 'O preço deste serviço mudou. Confira o novo valor antes de agendar.',
  booking_period_changed: 'O horário deste atendimento mudou. Atualize a agenda antes de confirmar.',
  booking_reschedule_busy: 'O atendimento está sendo processado. Tente confirmar a mudança em instantes.',
  booking_reschedule_linked: 'Este atendimento já tem cobrança ou transporte vinculado. Confira as condições com o suporte.',
  registry_required: 'Esta profissão exige o número de registro no conselho para continuar.',
  service_retired: 'Este serviço saiu da nossa lista. Escolha outro serviço.',
  too_many_services: 'Você pode escolher até 10 serviços. Tire algum da lista para salvar.',
  documents_missing: 'Faltam documentos obrigatórios para enviar o cadastro para análise.',
  terms_required: 'Falta aceitar os termos e confirmar que você tem 18 anos ou mais. Abra o cadastro de novo e responda.',
  review_not_allowed: 'A avaliação abre depois que você paga pelo app ou confirma que o serviço foi feito.',
  quote_expired: 'Este orçamento passou da validade ou já foi respondido.',
  quote_total_changed:
    'Este orçamento mudou depois que você abriu a página. Atualize a página e confira tudo de novo antes de aceitar.',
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
  offer_limit: 'Este plantão já tem o máximo de convites, ou a casa já convidou o máximo nas últimas 24 horas. Para convidar mais, crie outro plantão ou tente mais tarde.',
  shift_too_long: 'Um plantão dura no máximo 60 dias corridos. Para um período maior, crie mais de um plantão.',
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
  free_proposal_limit: 'Não foi possível enviar a proposta. Atualize a página e tente novamente.',
  // App, auth, data access and network
  backend_disabled: 'Isto ainda não está disponível nesta versão do app.',
  not_authenticated: 'Entre na sua conta para continuar.',
  session_expired: 'Por segurança, entre de novo para continuar.',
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
  not_configured: 'Isto ainda não está disponível. Tente mais tarde ou fale com uma pessoa.',
  pro_required: 'Esta operação está indisponível. Atualize a página e tente novamente.',
  profile_incomplete: 'Complete seu nome em Minha conta antes de continuar.',
  cpf_cnpj_required: 'Informe o CPF ou CNPJ para continuar.',
  customer_document_missing: 'Cadastre o CPF ou CNPJ do cliente antes de cobrar.',
  already_paid: 'Este item já foi pago. Não é possível cobrar de novo.',
  booking_not_canceled: 'A cobrança só é cancelada depois que o atendimento é cancelado.',
  booking_not_chargeable: 'Este atendimento não pode ser cobrado na situação atual.',
  booking_not_payable: 'Só atendimentos aceitos pelo profissional podem ser pagos.',
  quote_not_accepted: 'Só orçamentos aceitos pelo cliente podem ser cobrados.',
  platform_booking: 'Atendimentos vindos da plataforma são pagos pelo cliente no app.',
  own_booking: 'Este atendimento é cobrado pelo próprio profissional.',
  price_missing: 'O valor ainda não está definido. Confira o preço antes de continuar.',
  payment_in_progress: 'Este pagamento está em andamento. Espere 3 minutos e tente de novo.',
  provider_payment_account_missing: 'O recebimento ainda não foi ativado para este profissional.',
  payment_key_missing:
    'A conta de recebimento foi criada, mas a chave de cobrança não foi guardada. Fale com o suporte para concluir a ativação.',
  already_onboarded: 'O recebimento já está ativado para esta conta.',
  onboarding_in_progress: 'A ativação do recebimento já está em andamento. Aguarde alguns instantes e atualize a página.',
  payout_key_missing: 'Informe a sua chave Pix antes de receber.',
  payout_key_wait: 'A chave Pix foi trocada há menos de um dia. Tente de novo amanhã.',
  payout_nothing: 'Ainda não há valor livre para receber.',
  already_subscribed: 'Já existe uma assinatura anterior para esta conta.',
  no_subscription: 'Não há renovação ativa para cancelar.',
  provider_not_approved: 'Esta conta ainda não está aprovada para cobranças. Aguarde a análise do cadastro.',
  onboarding_ambiguous: 'Não conseguimos ligar a conta de recebimento deste documento ao seu cadastro. Fale com o suporte para concluir a ativação.',
  payment_replace_failed:
    'Não foi possível trocar a forma de pagamento agora. A cobrança anterior continua em aberto; tente de novo.',
  auth_delete_failed:
    'Seus dados pessoais foram anonimizados, mas o login não pôde ser removido. Tente excluir de novo ou fale com o suporte.',
  timeout: 'Demorou demais para responder. Tente de novo.',
  offline: 'Você está sem conexão com a internet.',
  network: 'Sem conexão no momento. Confira a internet e tente de novo.',
  server_error: 'Algo deu errado do nosso lado. Tente de novo em alguns minutos.',
  unknown: 'Algo deu errado. Tente de novo.',
};

/** Codes only an operator or administrator sees (release console, reconciliation, O17 scoreboard, support desk). */
export const OPERATOR_ERROR_CODES = [
  'ride_financial_mismatch', 'ride_financial_state', 'ride_operation_conflict', 'ride_reconciliation_required',
  'ride_psp_review', 'ride_psp_unknown', 'idempotency_conflict', 'invalid_ride_evidence', 'missing_driver_evidence',
  'invalid_validity', 'invalid_vehicle', 'driver_not_found', 'no_active_tariff', 'verified_route_required',
  'ride_registry_evidence_required', 'ride_registry_frozen', 'ride_registry_duplicate', 'ride_transit_connection_in_use',
  'ride_support_claimed', 'ride_support_not_owner', 'ride_urgent_support_overdue', 'ride_resolution_proof_required',
  'service_split_review', 'service_split_method', 'service_split_unavailable', 'service_commission_only',
  'o17_criteria_frozen', 'o17_criterion_not_frozen', 'o17_criterion_excluded', 'o17_criterion_duplicate',
  'o17_pilot_draft_conflict', 'o17_exclusion_reason_required', 'o17_live_proof_required', 'o17_live_reference_required',
  'o17_record_immutable', 'o17_proof_before_freeze', 'o17_live_deployment_required',
  'ride_activation_domain_unknown', 'ride_activation_evidence_required', 'ride_activation_switch_order',
  'ride_activation_needs_area', 'ride_activation_needs_modality', 'ride_activation_needs_finance',
  'ride_activation_not_operational', 'ride_activation_not_found', 'ride_activation_no_change',
  'ride_activation_pending_exists', 'ride_activation_not_pending', 'ride_activation_expired',
  'ride_activation_own_proposal', 'ride_activation_stale', 'ride_activation_proposer_inactive',
  'ride_activation_needs_safety', 'ride_activation_overlap', 'ride_activation_staff_invalid',
  'ride_activation_needs_pilot', 'ride_activation_method_unsupported', 'ride_activation_needs_corridor',
  'ride_activation_wallet_conflict', 'ride_tariff_too_soon', 'ride_tariff_date_taken', 'ride_tariff_started',
] as const satisfies readonly ErrorCode[];

/**
 * Codes of ride products the plan takes out of the menu (decision 1: modalities, family, company and fleet). They keep
 * today's sentences; rewrite them if the product comes back.
 */
export const HIDDEN_PRODUCT_ERROR_CODES = [
  'ride_invite_unavailable', 'ride_invite_reprice', 'ride_limit_exceeded', 'ride_mandate_revoked',
  'ride_account_role_required', 'ride_voucher_unavailable', 'ride_approval_required', 'ride_invoice_closed',
  'ride_invoice_contract_required', 'ride_invoice_contract_frozen', 'ride_invoice_program_frozen',
  'ride_invoice_credit_limit', 'ride_invoice_period_order', 'ride_invoice_no_payment', 'ride_minor_unavailable',
  'ride_fleet_review_required', 'ride_fleet_receiving_required', 'ride_account_owner_required',
  'ride_transfer_target_invalid', 'ride_transfer_dependents_open', 'ride_modality_unavailable',
  'ride_assistance_unavailable', 'ride_assistance_requote', 'ride_reserve_window', 'ride_terminal_unavailable',
  'ride_seat_unavailable', 'ride_block_unavailable', 'ride_extension_unavailable', 'ride_corridor_unavailable',
  'ride_seat_frozen', 'ride_rebook_limit', 'ride_voucher_pending', 'ride_voucher_on_hold', 'ride_voucher_returned',
  'ride_dependent_in_trip', 'ride_departure_not_ready', 'ride_taxi_fare_unavailable', 'ride_taxi_permit_required',
  'ride_taxi_permit_expired', 'ride_moto_clearance_missing', 'ride_moto_clearance_expired', 'ride_moto_vehicle_irregular',
  'ride_moto_helmet_missing', 'ride_moto_area_not_permitted', 'ride_moto_road_not_permitted', 'ride_moto_roads_required',
  'ride_pool_unavailable', 'ride_pool_price_above_cap', 'ride_pool_walk_above_limit', 'ride_pool_seats_full',
  'ride_pool_closed', 'ride_pool_frozen', 'ride_transit_unit_unavailable', 'ride_transit_request_open',
  'ride_transit_request_closed', 'ride_transit_request_expired', 'ride_rental_requirement_unmet',
  'ride_rental_state_invalid', 'ride_rental_deposit_invalid', 'ride_rental_outside_pickup_window', 'ride_av_outside_zone',
  'ride_av_outside_hours', 'ride_av_conditions_unmet', 'ride_av_confirmation_required', 'ride_av_state_invalid',
  'ride_order_reapproval_required', 'benefit_unavailable', 'ride_work_area_frozen', 'ride_pair_unavailable',
] as const satisfies readonly ErrorCode[];

export type ExemptErrorCode = (typeof OPERATOR_ERROR_CODES)[number] | (typeof HIDDEN_PRODUCT_ERROR_CODES)[number];
/** Codes a person can meet on the main paths: plain language, at most 20 words a sentence, and one next action. */
export type PersonErrorCode = Exclude<ErrorCode, ExemptErrorCode>;

/** Label of the one button an error offers (ErrorAlert with `withAction`). Waiting has no button. */
export const ERROR_ACTION_LABELS = {
  retry: 'Tentar de novo',
  signin: 'Entrar',
  back: 'Voltar',
  human: 'Falar com uma pessoa',
} as const;

/** First line of the WhatsApp message when a person asks for help from an error. */
export const helpMessage = (sentence: string): string => `Olá! Preciso de ajuda no WorkEasy. Apareceu: "${sentence}"`;
