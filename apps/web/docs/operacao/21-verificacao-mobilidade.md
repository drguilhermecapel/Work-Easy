# O21 · Verificação da mobilidade por critério

Em 1º de dezembro de 2026, a base de engenharia examinada foi [`04506cb`](https://github.com/drguilhermecapel/Work-Easy/tree/04506cbd2294f158b7276cfe82d146798b27b78a). O inventário relaciona cada um dos 47 critérios da [matriz O17](17-paridade-funcional-de-mobilidade.md) a código do produto, a uma regressão verificável e à evidência que ainda precisa ser conferida. Cada linha cita um cenário representativo. O aceite integral segue a definição do critério na matriz.

Para a primeira janela, selecionar as duas jornadas de automóvel econômico do corredor de São Paulo, **corrida avulsa** e **transporte vinculado a atendimento**. Cada uma tem 25 critérios locais. Antes do ensaio, conferir o recorte e o congelamento do denominador em `/admin/corridas/placar`. Registrar resultados por SHA, teste, plataforma e ambiente. Para a prova externa, registrar também praça, jornada, responsável, referência e data. A abertura do turno e a primeira viagem conciliada têm registros próprios. [Pacote O18](18-pacote-de-ativacao.md#5-registro-no-placar-o17)

Os 25 critérios dessa janela são PAR-101 a 107, PAR-201 a 203, PAR-206 e 207, PAR-301 a 308, PAR-401, PAR-402 e PAR-406 a 408. Por exemplo, o Pix do primeiro turno e o cartão têm provas próprias dentro de PAR-402.

### Situação do primeiro turno em 1º de dezembro de 2026

Às 19h08 UTC, a consulta agregada ao banco de produção encontrou os 47 IDs, zero aceites técnicos registrados, zero critérios locais cadastrados e zero atos de congelamento. Havia zero provas externas, disponibilidades e primeiras viagens no placar. O orçamento ativo somava R$ 0. As chaves de módulo, cotação, despacho e monetização estavam desligadas. No mesmo levantamento, a PWA pública servia `ba001050`, e o banco registrava 187 migrações. [Manifesto do site](https://workeasy.ia.br/.well-known/workeasy-release.json) · [Histórico de publicação](19-fechamento-de-engenharia.md#evidência-posterior-à-revisão)

O dossiê do corredor continua em preparação. Jurídico tem a minuta de credenciamento, Operações tem a consulta à seguradora e Finanças tem a consulta ao prestador de pagamentos. Os responsáveis arquivam os documentos emitidos no repositório restrito e registram a referência e a validade no console. A escolha do corredor e do turno depende da aferição de demanda e oferta nos dois sentidos. [Minutas para credenciamento, seguro e PSP](../juridico/14-minutas-rede-direta.md) · [Levantamento dos corredores candidatos](15-evidencias-m0.md) · [Atos e responsáveis](18-pacote-de-ativacao.md#1-resumo-dos-atos-externos)

### Conferência do placar em 3 de dezembro de 2026

As matrizes O17 e O21 têm os mesmos 47 IDs, na mesma ordem, nas seis etapas abaixo. Os 74 destinos locais citados nas linhas existem no repositório. Cada ligação identifica uma implementação ou uma regressão representativa.

| Etapa | IDs na matriz | Peso técnico em pontos | IDs com aceite registrado |
|---|---:|---:|---:|
| Passageiro | 7 | 20 | 0 |
| Motorista | 7 | 20 | 0 |
| Segurança, acessibilidade e suporte | 8 | 20 | 0 |
| Pagamentos e pós-viagem | 8 | 15 | 0 |
| Família e empresas | 8 | 10 | 0 |
| Modalidades regionais | 9 | 15 | 0 |
| **Total** | **47** | **100** | **0** |

A leitura agregada do placar em produção confirmou **0 de 47 IDs com aceite técnico**, equivalentes a **0 de 100 pontos**, e nenhum critério local cadastrado ou denominador congelado. O placar também registrou zero provas externas, disponibilidades vigentes e primeiras viagens. O ensaio A1–A9 tem evidência no workflow de homologação. Para cada jornada inicial, O18 prevê 25 critérios locais ainda a cadastrar e congelar antes do turno. [Ensaio A1–A9](https://github.com/drguilhermecapel/Work-Easy/actions/runs/46933326096/job/143648062495) · [Aceite e registro em O18](18-pacote-de-ativacao.md#5-registro-no-placar-o17)

O painel administrativo soma o peso de cada etapa multiplicado pela fração de critérios com aceite registrado e arredonda o total ao exibir. Um critério com várias referências de aceite conta uma vez. O crédito global continua calculado pelo servidor para o ambiente e o recorte da evidência. [Regras do placar O17](17-paridade-funcional-de-mobilidade.md#placar-e-evid%C3%AAncia-por-pra%C3%A7a)

## 1. Passageiro

| ID | Implementação verificável | Cenário no repositório | Evidência a obter |
|---|---|---|---|
| PAR-101 | [Busca e confirmação do ponto](../../components/mobility/RidePointInput.tsx) | [Homônimos, GPS recusado e pino pelo teclado](../../test/mobilidade/enderecos-passageiro.test.tsx) | Conferir rua, número e entrada com endereços reais do corredor e validar privacidade e exclusão do histórico. |
| PAR-102 | [Medição da rota](../../supabase/functions/ride-route-measure/handler.ts) | [Roteamento e contingência assistida](../../test/functions/ride-route-measure.test.ts) | Registrar licença e atribuição dos mapas e comparar rota exibida, cotada e percorrida em mão única e acesso restrito. |
| PAR-103 | [Opções de classe e capacidade](../../components/mobility/RideClassChoices.tsx) | [Cotação e veículo compatível](../../supabase/tests/database/201_passenger_journeys.test.sql) | Vistoriar veículos e conferir número de lugares, bagagem e oferta por classe na janela. |
| PAR-104 | [Preço e previsão na cotação](../../pages/mobilidade/Corridas.tsx) | [Preço da classe, aproximação e duração da viagem](../../supabase/tests/database/201_passenger_journeys.test.sql) | Confrontar preço com o livro em centavos e medir erro mediano e P90 da previsão em relação ao limite definido antes da coleta. |
| PAR-105 | [Acompanhamento do pedido e da reserva](../../components/mobility/PassengerRideUpdates.tsx) | [Sem oferta e reserva atrasada](../../supabase/tests/database/202_driver_dispatch.test.sql) | Confirmar recebimento pelo canal escolhido, tempo para agir e cobertura nos horários de pico e de menor oferta. |
| PAR-106 | [Mudança de parada ou destino](../../components/mobility/RideAmendmentPanel.tsx) | [Revisão e recusa das alterações](../../supabase/tests/database/201c_ride_route_amendments.test.sql) e [releitura após reconexão](../../test/mobilidade/revisao-trecho.test.tsx) | Ensaiar alteração recusada e reconexão, conferir caminho e preço vigentes por ator e validar a política de espera. |
| PAR-107 | [Cancelamento e remarcação](../../pages/mobilidade/Corridas.tsx) | [Recotação vencida e remarcação](../../supabase/tests/database/201c_ride_route_amendments.test.sql) | Conciliar recotação ou estorno com o PSP e conferir a volta cancelada após o serviço concluído. |

O ensaio de PAR-106 reproduz a perda de rede e uma primeira leitura malsucedida ao reconectar. A tela bloqueia decisões até reler o trecho. A nova leitura substitui percurso e preço exibidos, e o aceite usa somente a revisão atualizada. A homologação no corredor e nos aparelhos autorizados continua pendente.

## 2. Motorista

| ID | Implementação verificável | Cenário no repositório | Evidência a obter |
|---|---|---|---|
| PAR-201 | [Turno e disponibilidade](../../pages/mobilidade/Motorista.tsx) | [Documento vencido e preservação de compromissos na pausa](../../supabase/tests/database/202_driver_dispatch.test.sql) | Alternar papéis em aparelhos Android e iOS com permissão negada e verificar documentação do veículo da praça. |
| PAR-202 | [Despacho e radar de ofertas](../../supabase/migrations/20261127110201_driver_dispatch_journey.sql) | [Recusa, expiração e aceite idempotente](../../supabase/tests/database/202_driver_dispatch.test.sql) e [releitura do painel após reconexão](../../test/mobilidade/driver-operation.test.tsx) | Testar dois motoristas em aparelhos bloqueados, conferir atribuição única e medir o tempo de reoferta no corredor. |
| PAR-203 | [Navegação por etapa](../../pages/mobilidade/DriverNavigation.tsx) | [Recálculo da rota e autorização](../../test/functions/ride-driver-navigation.test.ts) | Seguir até a entrada, errar uma conversão, retomar após perda do sinal e verificar o fim da coleta em cada sistema móvel. |
| PAR-204 | [Destino preferido e sequência de compromissos](../../supabase/migrations/20261127110202_driver_preferences_reservations.sql) | [Filtro por direção e retirada da preferência](../../supabase/tests/database/202_driver_dispatch.test.sql) | Medir aproximação entre compromissos, simular atraso e conferir quais informações chegam ao passageiro seguinte. |
| PAR-205 | [Reserva e fila do aeroporto](../../supabase/migrations/20261127110202_driver_preferences_reservations.sql) | [Geocerca, saída, reentrada e suplência](../../supabase/tests/database/202_driver_dispatch.test.sql) | Obter autorização do terminal e testar a prioridade da fila, falta do motorista e reposição no local. |
| PAR-206 | [Extrato do motorista](../../pages/mobilidade/DriverEconomics.tsx) | [Pagamento parcial, estorno posterior e virada de mês](../../supabase/tests/database/202_driver_economics.test.sql) | Confrontar o extrato semanal com repasses do PSP, inclusive estorno de uma semana anterior. |
| PAR-207 | [Apuração de renda, km e tempo](../../supabase/migrations/20261127110203_driver_economics.sql) | [Intervalos sobrepostos, km vazios e denominador zero](../../supabase/tests/database/202_driver_economics.test.sql) | Comparar com diário consentido de uma semana, incluindo espera, retorno vazio e atendimento como prestador. |

No ensaio do PAR-202, a primeira consulta ao reconectar falha. O painel conserva a oferta anterior para consulta e mantém as ações suspensas. Atualizar consulta o servidor novamente. Depois da resposta, o painel substitui a oferta e permite agir sobre a etapa atual. O ensaio em aparelhos físicos e a medição do despacho no corredor seguem no roteiro de campo.

## 3. Segurança, acessibilidade e suporte

| ID | Implementação verificável | Cenário no repositório | Evidência a obter |
|---|---|---|---|
| PAR-301 | [PIN de embarque por trecho](../../components/mobility/safety/RideCommunication.tsx) | [PIN inválido, expirado ou reutilizado e mudança de motorista](../../supabase/tests/database/203_ride_safety.test.sql) | Conferir placa e identidade nos aplicativos instalados e ensaiar recuperação de acesso pelo plantão. |
| PAR-302 | [Compartilhamento revogável e conversa](../../components/mobility/safety/RideCommunication.tsx) | [Revogação, acesso do destinatário e troca de condutor](../../supabase/tests/database/203_ride_safety.test.sql) e [revalidação do convite após reconexão](../../test/mobilidade/parties-wiring.test.tsx) | Testar entrega e revogação entre contas em aparelhos distintos após perda de conexão e ao final do trecho. |
| PAR-303 | [Socorro e discador](../../components/mobility/safety/Incident.tsx) | [Desvio, sinal antigo e parada](../../supabase/tests/database/203_ride_safety.test.sql) e [discador em ensaio](../../test/mobilidade/safety.test.tsx) | Exercitar GPS em campo autorizado, falso positivo e discador com destino de teste. Conferir a resposta do plantão. |
| PAR-304 | [Incidente com anexo e sinistro](../../components/mobility/safety/Incident.tsx) | [Consentimento, acesso e expurgo de mídia](../../supabase/tests/database/203_ride_safety.test.sql) | Arquivar apólice vigente e protocolo de sinistro de treinamento homologado pela seguradora. |
| PAR-305 | [Modo simplificado](../../components/mobility/safety/common.tsx) e [sinal de chegada](../../components/mobility/safety/PickupCue.tsx) | [Alternância de modo e leitura do PIN](../../test/mobilidade/safety.test.tsx) | Confirmar preço, PIN e emergência com TalkBack e VoiceOver, navegação por foco e texto a 200% na jornada instalada. |
| PAR-306 | [Assistência por trecho](../../supabase/migrations/20261127110303_ride_trust_access.sql) | [Vínculo do equipamento e da capacitação com o veículo](../../supabase/tests/database/206b2_ride_access.test.sql) | Demonstrar embarque físico com motorista capacitado, equipamento conferido e alternativa disponível na área. |
| PAR-307 | [Participantes e protocolo do incidente](../../supabase/migrations/20261127110305_ride_incident_participants.sql) e [painel do plantão](../../components/mobility/safety/RideSafetyAdmin.tsx) | [Mediação de objeto perdido, troca de motorista e atribuição no plantão](../../supabase/tests/database/203_ride_safety.test.sql) e [releitura do painel após assumir uma ocorrência](../../test/mobilidade/safety.test.tsx) | Medir tempos dos canais de atendimento, ensaiar troca entre titular e suplente e verificar cobertura até o último retorno. |
| PAR-308 | [Avaliação, bloqueio e recurso](../../supabase/migrations/20261127110303_ride_trust_access.sql) | [Bloqueio nos dois sentidos e decisões sobre recurso](../../supabase/tests/database/203_ride_safety.test.sql) e [restrição de quem já tinha viagem aceita e recurso sem parte da ocorrência](../../supabase/tests/database/20261231_ride_trips_and_safety.test.sql) | Demonstrar revisão independente, comunicação da decisão e cumprimento dos prazos na política antidiscriminação. |

No ensaio de PAR-302, a viagem compartilhada oculta os dados durante a perda de conexão. Ao reconectar, a página aguarda nova confirmação do servidor. O convite revogado fica indisponível, e o convite vigente passa a exibir a posição atualizada. A prova em aparelhos físicos e contas autorizadas continua no roteiro de A5.

## 4. Pagamentos e pós-viagem

| ID | Implementação verificável | Cenário no repositório | Evidência a obter |
|---|---|---|---|
| PAR-401 | [Termos de preço por trecho](../../supabase/migrations/20261127110401_ride_payment_orders.sql) | [Tarifa congelada, espera e teto autorizado](../../supabase/tests/database/204_ride_payment_orders.test.sql) | Finanças confere o cálculo por pagador em centavos, os adicionais e a regra vigente de cada corredor. |
| PAR-402 | [Checkout Pix e cartão](../../supabase/functions/_runtime/ride-order.ts) | [Emissão concorrente, líquido insuficiente e reentrega de eventos](../../test/functions/ride-order-psp.test.ts) | Homologar conta, carteira e Pix e confrontar líquido e split da primeira transação. Validar cartão em sua própria liberação. |
| PAR-403 | [Recebimento e troco em espécie](../../supabase/migrations/20261127110401_ride_payment_orders.sql) | [Desacordo, confirmação do valor e Pix pelo saldo](../../supabase/tests/database/204_ride_payment_orders.test.sql) | Autorizar numerário na praça e conferir valor em mãos, saldo e fechamento de caixa. |
| PAR-404 | [Partilha e gorjeta](../../supabase/migrations/20261127110401_ride_payment_orders.sql) | [Convite expirado ou recusado, soma das partes e gorjeta](../../supabase/tests/database/204_ride_payment_orders.test.sql) | Homologar o repasse integral da gorjeta e a devolução da parte de cada pagador pelo meio autorizado. |
| PAR-405 | [Benefício por financiador](../../supabase/migrations/20261127110401_ride_payment_orders.sql) | [Concorrência de resgate](../../scripts/test-ride-payment-races.mjs) e [devolução por fonte](../../supabase/tests/database/204_ride_payment_orders.test.sql) | Aprovar regra e orçamento da campanha e conciliar custo, saldo e gasto com o financiador. |
| PAR-406 | [Recibos de ordens por titular](../../supabase/migrations/20261127110401_ride_payment_orders.sql) | [Visibilidade por papel e recibo revisto após estorno](../../supabase/tests/database/143_ride_receipts.test.sql) | Validar emissão fiscal e retenção aplicáveis, comparar recibo, comissão e extrato real. |
| PAR-407 | [Decisão e estorno por fonte](../../supabase/migrations/20261127110404_ride_refund_exclusivity.sql) | [Parcial, saldo e recuperação do split](../../test/functions/ride-order-psp.test.ts) | Homologar estorno parcial e disputa e comprovar a devolução pelo PSP e a recuperação do repasse. |
| PAR-408 | [Reserva de saque](../../supabase/migrations/20261127110401_ride_payment_orders.sql) | [Uma reserva e um débito após timeout](../../supabase/tests/database/204_ride_payment_orders.test.sql) | Conferir o primeiro depósito real, taxas, líquido e extrato. O saque sob demanda tem homologação própria. |

## 5. Família, terceiros, empresas e frotas

| ID | Implementação verificável | Cenário no repositório | Evidência a obter |
|---|---|---|---|
| PAR-501 | [Convite para outro adulto](../../components/mobility/parties/RiderInvite.tsx) | [Rota medida copiada para a conta do passageiro, com teto do pagador](../../supabase/tests/database/211a_delegated_measured_routes.test.sql) | Entrega e revogação do convite por canal confirmado e assistência telefônica a quem viaja sem conta. |
| PAR-502 | [Grupo familiar](../../components/mobility/parties/FamilyPanel.tsx) | [Limites e extrato após retirada do membro](../../supabase/tests/database/205b_ride_family.test.sql) e [disputa pelo último saldo](../../scripts/test-ride-party-races.mjs) | Conferir o método do titular no PSP, extrato conciliado e prazos de retenção. |
| PAR-503 | [Acompanhante de confiança](../../components/mobility/parties/CompanionPanel.tsx) | [Retirada da delegação preserva o suporte da pessoa](../../test/mobilidade/companions-dependents.test.tsx) | Pessoas idosas completam pedido e cancelamento com leitor de tela e texto ampliado, com apoio humano disponível. |
| PAR-504 | [Cadastro pelo responsável](../../components/mobility/parties/DependentPanel.tsx) | [Política por faixa e área, PIN incorreto, alerta e escalonamento](../../supabase/tests/database/205b2_ride_dependents.test.sql) | Parecer, apólice e condutores habilitados para a faixa etária. Realizar ensaio supervisionado registrando a necessidade de consulta pela tela do responsável. |
| PAR-505 | [Central de convidados corporativos](../../components/mobility/business/GuestDesk.tsx) | [Papéis, convidado e isolamento entre empresas](../../supabase/tests/database/205c_ride_business.test.sql) | Verificar empresa e contrato, alternar perfil pessoal e profissional e conferir campos efetivamente exportados. |
| PAR-506 | [Programas e vouchers](../../supabase/migrations/20261127110504_ride_organizations_vouchers.sql) | [Concorrência do saldo](../../scripts/test-ride-party-races.mjs) e [devolução da reserva](../../supabase/tests/database/207a_ride_voucher_release_hold.test.sql) | Finanças confirma prazo de retenção do voucher, aviso às partes e validade da aplicação tardia (DD124). Conciliar estorno e complemento. |
| PAR-507 | [Cobrança corporativa contratada](../../supabase/migrations/20261129191158_ride_corporate_invoice_collection.sql) | [Competência, estorno posterior e relatórios por centro de custo](../../supabase/tests/database/205c2_ride_invoices.test.sql) e [recebível da fatura](../../supabase/tests/database/212c_corporate_invoice_collection.test.sql) | Homologar o contrato e o PSP, conferir crédito, tratamento fiscal e a primeira competência conciliada. |
| PAR-508 | [Cessão de veículo](../../services/rideFleets.ts) e [recebimento pela frota](../../supabase/migrations/20261129191538_fleet_receiving.sql) | [Troca de motorista, vencimento e isolamento entre frotas](../../supabase/tests/database/205d_ride_fleets.test.sql) e [carteira congelada e estorno](../../supabase/tests/database/212b_fleet_receiving.test.sql) | Conferir cessão, seguro, vistoria, titularidade da carteira, regra fiscal e primeiro repasse pelo PSP contratado. |

## 6. Modalidades

O catálogo diferencia consulta, cotação, despacho e cobrança por praça. Táxi, moto, compartilhada, transporte por operador, locação e veículo autônomo têm jornadas específicas de ensaio. Conferir o alcance de cada integração antes de autorizar uma modalidade. [Arquitetura do catálogo](../arquitetura/modalidades-e-catalogo-de-corridas.md)

| ID | Implementação verificável | Cenário no repositório | Evidência a obter |
|---|---|---|---|
| PAR-601 | [Classe, capacidade e preferências](../../components/mobility/RideClassChoices.tsx) | [Bagagem incompatível, alternativa consentida e tratamento do cão-guia](../../test/mobilidade/classes-acesso.test.tsx) | Vistoriar veículos e medir oferta e espera por classe no turno. Conferir tarifa, repasse e prioridade. |
| PAR-602 | [Opções de assistência e equipamento](../../components/mobility/modes/AccessOptions.tsx) | [Veículo incompatível, equipamento vencido e tempo de embarque](../../supabase/tests/database/206b2_ride_access.test.sql) | Pessoas com deficiência validam o percurso, o embarque e a contingência com condutor treinado, equipamento vistoriado e seguro. |
| PAR-603 | [Cotações de táxi e moto](../../services/rideTaxiMoto.ts) | [Preço final e recusa do taxista, vias permitidas e capacetes da moto](../../supabase/tests/database/208a_ride_taxi_moto.test.sql) | Verificar separadamente licença e regra tarifária do táxi, autorização de via, equipamento e seguro da moto. A consulta da moto usa as vias declaradas. |
| PAR-604 | [Reserva e voo](../../components/mobility/modes/ReservePanel.tsx) e [assentos de van](../../components/mobility/modes/ShuttleSeats.tsx) | [Atraso, remarcação e último assento](../../test/mobilidade/reserva-shuttle.test.tsx) e [tempo de aproximação entre compromissos](../../supabase/tests/database/212a_van_approach_calendar.test.sql) | Conferir autorização do terminal, frota, grade e medições dos dois sentidos. Ensaiar troca de terminal e contingência do motorista. |
| PAR-605 | [Partida e aceite individual](../../services/rideShared.ts) | [Dois pedidos, desistência, lotação, desvio e recibo individual](../../supabase/tests/database/208b_ride_shared.test.sql) | Demonstrar ocupação, desvio, garantia de retorno e proteção de endereço em corredor com demanda observada. |
| PAR-606 | [Bloco por hora e corredor intermunicipal](../../supabase/migrations/20261127110606_ride_hourly_intercity.sql) | [Medição válida, extensão com aceite e preço do retorno sem passageiro](../../test/mobilidade/hora-intermunicipal.test.tsx) | Validar área de destino, seguro e rota de regresso. Finanças confirma a incidência da comissão sobre o custo do retorno vazio (DD120). |
| PAR-607 | [Linhas, conexão e inventário do operador](../../services/rideTransit.ts) | [Transporte e micromobilidade](../../supabase/tests/database/208c_ride_transit_micro.test.sql) e [identidade da parada conectada](../../supabase/tests/database/211h_transit_connection_identity.test.sql) | Conferir dados licenciados, conexão acessível e interrupção. Venda ou desbloqueio exige contrato e confirmação do operador. |
| PAR-608 | [Locação sem motorista](../../services/rideRental.ts) | [Retirada indisponível, avaria contestada, caução e recibo da locadora](../../test/mobilidade/rental.test.tsx) | Locadora, seguradora e PSP validam contrato, disponibilidade, devolução da caução e remuneração conciliada. |
| PAR-609 | [Viagem autônoma com parceiro](../../services/rideAutonomous.ts) | [Recusa, limite de zona, parada segura e recuperação assistida](../../supabase/tests/database/208e_ride_autonomous.test.sql) | Obter licença da zona, seguro e integração do parceiro e realizar ensaio supervisionado com recuperação pela central. |

## Distribuição por canal

Conferência de 1º de dezembro de 2026 no ambiente Linux amd64. A pré-release disponível era a `v0.1.1` do commit `a38d7ce`, anterior a esta revisão de mobilidade. O site tinha revisão própria. [Pré-release e manifesto de arquivos](https://github.com/drguilhermecapel/Work-Easy/releases/tag/v0.1.1) · [Execução da tag](https://github.com/drguilhermecapel/Work-Easy/actions/runs/45883687002)

| Canal | Resultado observado | Prova restante |
|---|---|---|
| Site e PWA | Os dois domínios publicaram o marcador `ba00105`. O manifesto declarou `standalone`, escopo `/` e quatro ícones. Os quatro ícones, o service worker, `/corridas` e `/corridas/motorista` responderam HTTP 200 com os tipos esperados via HTTPS. | O Chromium desta máquina recusou a cadeia TLS do proxy. Instalar e atualizar a revisão candidata e exercitar sessão e recuperação no canal alvo. |
| Linux amd64 | O SHA-256 e o tamanho dos dois downloads coincidiram com o manifesto da tag e o `SHA256SUMS`. A extração do DEB 0.1.1 validou os cinco arquivos internos. O AppImage extraído abriu uma janela visível WorkEasy de 1280 × 860 em X11. | A execução direta do AppImage requer FUSE, ausente no ambiente. O executável do DEB requer WebKitGTK 4.1, também ausente. Instalar, atualizar e remover o candidato com as dependências do destino. |
| Windows e macOS | O manifesto lista EXE e MSI x64 sem assinatura de distribuição e DMG universal sem verificação de Developer ID e notarização. | Assinar o candidato e testar instalação e atualização no Windows e em Macs Intel e Apple Silicon. |
| Android e iOS/iPadOS | A tag pulou os passos de APK e simulador iOS. O manifesto desta pré-release contém apenas arquivos web e desktop. | Distribuir o AAB assinado pelo Play interno e o IPA pelo TestFlight. Conferir instalação e atualização em Android, iPhone e iPad e executar A5 nos telefones. |

A prova de GPS e push em aparelhos físicos tem roteiro próprio em [O18](18-pacote-de-ativacao.md#preparação-do-projeto-e-dos-aparelhos). O aceite de cada distribuição usa a revisão do pacote efetivamente instalado. [GUI-129](https://linear.app/guilherme-capel/issue/GUI-129/homologar-distribuicao-dos-aplicativos-por-canal)
