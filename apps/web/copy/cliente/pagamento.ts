// Texts of paying with Pix on the booking screen (components/cliente/PixPayNow.tsx, plan SC-09).
// Convention in docs/arquitetura/textos.md. No promise of safety or of a deadline (test/claims-guard.test.ts).

export const pagamento = {
  titulo: (valor: string) => `Pagamento: ${valor}`,
  // The two sentences of decision 22 of the plan: where the money goes and how to ask for it back
  destino: 'Você paga ao WorkEasy, que passa ao profissional a parte dele. A tarifa do Pix não é somada ao seu valor.',
  // Payment kept until the client confirms the job (DD240)
  destinoRetido: 'O seu pagamento fica guardado com o WorkEasy. O profissional só recebe depois que você confirmar aqui que o serviço foi feito. Se você não responder nem avisar um problema em 7 dias, ele recebe do mesmo jeito. A tarifa do Pix não é somada ao seu valor.',
  devolucao: (numero: string) => `Se o serviço não acontecer, peça a devolução pelo atendimento ao cliente e diga o número ${numero}.`,
  sac: 'Atendimento ao cliente',
  pagar: 'Pagar com Pix',
  gerando: 'Gerando o Pix…',

  documentoTitulo: 'CPF ou CNPJ',
  documentoTexto: 'Pedido só no primeiro pagamento.',
  documentoFalta: 'Escreva o seu CPF ou CNPJ.',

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

  maisOpcoes: 'Outras formas de pagar',
  cartao: 'Pagar com cartão de crédito',
  boleto: 'Pagar com boleto',
  outraPagina: 'Cartão e boleto abrem a página de pagamento, fora do app. Os dados do cartão nunca são digitados aqui.',
  abrirPagina: 'Abrir a página de pagamento',
} as const;
