// Texts of the documents asked for by stage (plan QT-03). Convention in docs/arquitetura/textos.md.

export const verificacao = {
  etapas: {
    entrada: 'Necessário para enviar o cadastro.',
    aprovacao: 'Necessário para receber pedidos. Pode ser enviado depois do cadastro.',
    repasse: 'Pedido só antes de cobrar o primeiro cliente, na ativação do recebimento.',
  },
  ativar: 'Ativar o recebimento',
  ativado: 'Recebimento ativado',
  faltaEntrada: (itens: string) => `Envie os documentos: ${itens}.`,
  faltaAprovacao: (itens: string) => `Para receber pedidos, envie: ${itens}.`,
  ocupacaoEmAnalise: 'A equipe está analisando a sua ocupação. Os pedidos chegam depois dessa aprovação.',
  faltaRepasse: 'Ative o recebimento antes de cobrar o primeiro cliente.',
} as const;
