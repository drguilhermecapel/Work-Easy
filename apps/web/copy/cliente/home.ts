// Texts of the simple Home (pages/HomeSimples.tsx, plan SC-03): one question, the cell's shortcuts, the ride
// shortcut and the work door. Convention in docs/arquitetura/textos.md.

export const home = {
  question: 'O que você precisa?',
  placeholder: 'Ex.: minha pia está vazando',
  search: 'Buscar',
  suggestions: 'Sugestões',
  shortcutsTitle: 'Mais pedidos',
  ride: 'Pedir uma corrida',
  rideHint: 'Veja as opções, inclusive em outros apps',
  work: 'Quero trabalhar',
  all: 'Ver todos os serviços',
  city: 'Serviços na cidade de São Paulo',
  otherCity: 'Não é de São Paulo? Por enquanto atendemos só aqui.',
  ongoingTitle: 'Em andamento',
  ongoingKinds: { pedido: 'Pedido', atendimento: 'Serviço' },
  /** The one action of the "Em andamento" card. */
  ongoingAction: {
    accepted: 'Pagar para confirmar',
    completed: 'Confirmar e avaliar',
    disputed: 'Ver a contestação',
    pedido: 'Ver respostas',
    atendimento: 'Ver o serviço',
  },
  ongoingAll: 'Ver todos os meus serviços',
} as const;
