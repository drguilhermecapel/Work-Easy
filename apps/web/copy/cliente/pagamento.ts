// Texts of paying with Pix on the booking screen (components/cliente/PixPayNow.tsx, plan SC-09).
// Convention in docs/arquitetura/textos.md. No promise of safety or of a deadline (test/claims-guard.test.ts).

export const pagamento = {
  titulo: 'Pagamento',
  valor: (valor: string) => `Valor combinado: ${valor}`,
  // The two sentences of decision 22 of the plan: where the money goes and how to ask for it back
  destino: 'Você paga ao WorkEasy, que passa ao profissional a parte dele. A tarifa do Pix não é somada ao seu valor.',
  devolucao: 'Se o serviço não acontecer, peça a devolução pelo atendimento ao cliente, com o número deste atendimento.',
  sac: 'Atendimento ao cliente',
  pagar: 'Pagar com Pix',
  gerando: 'Gerando o Pix…',
  semSair: 'Pague com Pix sem sair do app.',

  documentoTitulo: 'CPF ou CNPJ',
  documentoTexto: 'Pedido só no primeiro pagamento, para emitir a cobrança.',

  qrTitulo: 'Pix para pagar',
  qrTexto: 'Abra o app do seu banco, escolha Pix e leia o código ou cole o código copiado.',
  qrAlt: 'Código QR do Pix para pagar este atendimento',
  copiaCola: 'Pix copia e cola',
  copiar: 'Copiar código',
  esperando: 'Esperando o pagamento. Esta tela muda sozinha quando ele chegar.',
  verificar: 'Não atualizou? Verificar agora',
  verificando: 'Verificando…',
  aindaNao: 'Ainda não recebemos o pagamento.',
  semCodigo: 'O código do Pix não veio. Abra a página de pagamento abaixo.',
  trocarPix: 'Prefere Pix? Gere o código aqui.',
  minhaConta: 'Ir para Minha conta',

  maisOpcoes: 'Mais opções',
  cartao: 'Pagar com cartão de crédito',
  boleto: 'Pagar com boleto',
  outraPagina: 'Cartão e boleto abrem a página de pagamento, fora do app. Os dados do cartão nunca são digitados aqui.',
  abrirPagina: 'Abrir a página de pagamento',

  recebidoTitulo: 'Pagamento recebido',
  recebidoTexto: 'O profissional vê que o pagamento chegou. Agora é só esperar o dia combinado.',
} as const;
