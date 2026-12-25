// Texts of the quote a professional sends by link (pages/publico/Orcamento.tsx, DD237). Whoever opens it may have no
// account. Convention in docs/arquitetura/textos.md.

export const orcamento = {
  de: 'Orçamento de',
  para: (nome: string) => `Para: ${nome}`,
  emitido: (data: string) => `Feito em ${data}`,
  valido: (data: string) => `Válido até ${data}`,
  itens: 'O que está incluído',
  semItens: 'Este orçamento não tem itens detalhados.',
  item: (quantidade: string, preco: string) => `${quantidade} × ${preco}`,
  total: 'Total',
  observacoes: 'Observações',

  aceitar: 'Aceitar orçamento',
  recusar: 'Recusar',
  semPagar: 'Aceitar não faz o pagamento. Você combina com o profissional como pagar.',
  aceitarPergunta: (total: string) => `Aceitar este orçamento de ${total}?`,
  recusarPergunta: 'Recusar este orçamento?',
  consequencia: 'O profissional vê a sua resposta no WorkEasy.',
  simAceitar: 'Sim, aceitar',
  simRecusar: 'Sim, recusar',
  voltar: 'Voltar',
  imprimir: 'Imprimir ou salvar em PDF',

  situacao: {
    accepted: 'Orçamento aceito. O profissional já pode ver a sua resposta.',
    declined: 'Orçamento recusado. O profissional já pode ver a sua resposta.',
    expired: 'Este orçamento passou da validade. Peça um novo ao profissional.',
  },

  jaRespondido: 'Este orçamento já foi respondido.',
  linkErrado: 'Não encontramos este orçamento. Peça um novo link ao profissional.',
  naoEncontrado: 'Orçamento não encontrado',
  naoEncontradoAjuda: 'Confira o link ou peça um novo ao profissional.',
  demoTitulo: 'Orçamentos online ainda não disponíveis',
  demoTexto: 'Nesta versão de demonstração, não há orçamentos reais para responder.',
} as const;
