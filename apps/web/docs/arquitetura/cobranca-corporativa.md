# Cobrança de faturas corporativas

A implementação de PAR-507 acrescenta um recebível corporativo à composição mensal já existente. A fatura fechada continua imutável. A cobrança recebe somente a parte da empresa: não cobra novamente o complemento pessoal e não cria outra ordem, comissão, saldo ou repasse para o motorista.

A entrega está na [PR #78](https://github.com/drguilhermecapel/Work-Easy/pull/78). Nenhuma autorização, carteira, cliente empresarial ou credencial real é semeada. Os atos de [O18](../operacao/18-pacote-de-ativacao.md) continuam exigindo evidência externa.

## Contrato antes do compromisso

Em `/admin/corridas/liberacao`, **Cobrança de empresas** registra uma proposta com empresa conferida, identificador do cliente empresarial no Asaas, referências contratual, fiscal e de homologação do PSP, limite de crédito, prazo de pagamento e validade. A referência contratual deve especificar regime pós-pago e compensação de créditos nas competências seguintes. A referência fiscal comprova a definição aprovada pelo responsável; o cadastro não emite nota fiscal nem escolhe um tratamento tributário.

O proponente seleciona os programas cujo custeio corresponde ao mesmo contrato. Um programa só pode receber seu primeiro vínculo antes de conceder qualquer voucher. Aprovação e reserva serializam pelo mesmo programa; uma reserva concorrente não transforma um compromisso anterior em cobrança posterior. A aprovação segue o console existente: outro administrador financeiro ativo confere a proposta, que vence em 72 horas. Suspender ou encurtar a validade é imediato, por um administrador, com motivo e auditoria.

Programas anteriores, sem vínculo, permanecem como demonstrativos. Não há conversão retroativa. Cada voucher novo congela seu contrato. Depois do primeiro compromisso, cliente, referências e prazo desse contrato não são reescritos. Novos termos exigem outro contrato e novos programas; encerrar uma conta ou trocar seu titular não transfere o recebível para a conta pessoal de ninguém.

O limite considera vouchers reservados, inclusive os retidos além da janela de uso, valores aplicados e devolvidos, créditos aceitos e recebimentos corporativos efetivos. Ultrapassá-lo aborta a reserva inteira. Revogar o contrato ou perder sua validade impede novos compromissos. O bloqueio não transforma a parcela da empresa em dívida pessoal do passageiro.

## Da fatura ao pagamento

O financeiro fecha os meses pelo fluxo existente. Titular ou gestor da empresa abre a composição em `/corridas/empresa` e escolhe **Preparar pagamento Pix da empresa**. Abrir a página não emite cobrança.

Para preparar o recebível, todos os itens faturáveis da competência precisam ter sido reservados sob o mesmo contrato pós-pago. Competência com itens de custeio anterior ou com contratos diferentes fica sem cobrança automática; o financeiro precisa conferir a composição. Esse bloqueio evita atribuir a uma autorização valores que ela não cobriu. O complemento pessoal continua informativo e fora do total.

As competências do contrato são preparadas em ordem, incluindo meses negativos. A transação congela o total do demonstrativo, o crédito anterior, o crédito utilizado, o restante para a próxima competência, o valor a pagar, o cliente e o vencimento. Uma competência inteiramente compensada gera apenas registro de crédito, sem chamar o processador. A chave única por fatura e a trava do contrato impedem consumir o mesmo crédito em duas solicitações simultâneas.

O prazo é contado, em dias corridos de São Paulo, desde a preparação, conforme o contrato informado. Não há juros, multa, desconto ou antecipação automática acrescentados pela aplicação.

## Integração e conciliação

As funções `ride-invoice-checkout` e `ride-invoice-webhook` usam canal configurado especificamente para a cobrança empresarial. A referência externa é `we-invoice-live:<id-da-fatura>` ou `we-invoice-test:<id-da-fatura>`. O código pesquisa uma cobrança existente antes de emitir; só uma tentativa obtém a concessão de envio. Se o POST perder a resposta, a tentativa seguinte recupera pela referência e nunca repete a criação sem comprovação. Duas cobranças na mesma referência deixam a obrigação em conferência persistente.

O webhook é um aviso, não prova de recebimento. A função relê o pagamento individual na conta configurada do Asaas e confere cliente, referência, método Pix, moeda, valor, vencimento, líquido e ausência de split. Esta cobrança repõe a verba corporativa que já financiou a viagem; enviar outro split pagaria o mesmo serviço duas vezes.

`CONFIRMED` fica em liquidação. `RECEIVED` registra recebimento disponível. A URL hospedada só aparece para um pagamento pendente conferido. Valores recebidos e devolvidos não diminuem com eventos atrasados; um GET antigo não reabre o link após cancelamento ou liquidação. Eventos idênticos não repetem movimento. A conciliação de uma obrigação existente continua possível depois da revogação contratual.

Uma devolução corporativa comprovada é registrada separadamente e suspende novas obrigações e cobranças do contrato. Ela não executa outro estorno de voucher, não reabre a fatura e não consome automaticamente crédito posterior. O financeiro deve confrontar a devolução no PSP com os créditos das competências seguintes antes de definir o tratamento contratual. Não há liberação automática dessa suspensão, refaturamento ou baixa manual fictícia. Esse é o tratamento conservador de uma exceção financeira cuja regra externa ainda precisa ser definida.

Em **Conferir recebimento por fatura**, o financeiro consulta uma referência exata, inclusive antiga. A projeção mostra empresa, competência, referência no PSP, valores, tarifa e situação. Não inclui viajante, endereço ou trajeto. A identificação do pagamento permite confrontar a obrigação no PSP sem expor chaves de API.

## Configuração de cada ambiente

As variáveis do servidor são `RIDE_INVOICE_ENVIRONMENT=live|simulation`, `RIDE_INVOICE_{LIVE|TEST}_ENABLED`, `RIDE_INVOICE_{LIVE|TEST}_API_KEY` e `RIDE_INVOICE_{LIVE|TEST}_WEBHOOK_TOKEN`. O token deve ter pelo menos 32 caracteres. Não existe fallback para credencial de corrida individual, prestador, assinatura ou outro ambiente. Valores ausentes deixam o canal indisponível.

O endpoint de webhook não exige JWT; ele verifica seu token próprio e relê o pagamento canônico. O checkout exige sessão e papel ativo de titular ou gestor na empresa. As RPCs da ponte financeira são exclusivas do papel de serviço. Todas as tabelas ficam em `private`, com RLS e sem privilégios diretos para os papéis da API. As funções fixam o `search_path`.

Contrato aprovado não liga a rede, a monetização ou a liberação financeira. A emissão real exige também essas liberações vigentes, capacidade `invoice` e homologação efetiva do canal. Não foram feitas chamadas ao PSP real durante a implementação.

## Evidência reproduzível

- `212c_corporate_invoice_collection.test.sql`: jornada com vouchers, faturas e estorno, créditos entre competências, imutabilidade, limite, identidade do cliente, autorização, aprovação por duas pessoas, isolamento de ambiente e conciliação.
- `test-ride-party-races.mjs`: serialização de compromissos e recebíveis no banco descartável.
- `ride-invoice-psp.test.ts`: corpo enviado ao processador, recuperação após falha de comunicação, duplicidade, divergência de valor/cliente/moeda/vencimento/split, liquidação, recebimento e devolução canônicos.
- `invoice-collection.test.tsx`: preparar só por ação explícita, ausência de chamada ao PSP quando há crédito, corpo sem valor controlado pelo navegador e URL hospedada restrita.
- Testes do workflow: webhook publicado com token próprio e checkout publicado com JWT, mantendo as funções de ensaio fora da produção.

O resultado integrado e o SHA estão nos checks da PR. Esses testes usam fixtures e banco descartável; não são homologação do PSP nem confirmação fiscal.

## Referências do processador

Documentação oficial consultada em 29/11/2026: [criar cobrança](https://docs.asaas.com/reference/criar-nova-cobranca), [recuperar cobrança individual](https://docs.asaas.com/reference/recuperar-uma-unica-cobranca), [eventos de cobrança](https://docs.asaas.com/docs/webhook-para-cobrancas) e [guia de cobranças](https://docs.asaas.com/docs/guia-de-cobrancas).
