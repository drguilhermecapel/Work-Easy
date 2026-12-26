// Texts of the simple Home (pages/HomeSimples.tsx, plan SC-03): one question, the cell's shortcuts and the work
// door. The words of the search and of the way to the rides are in busca.ts. Convention in docs/arquitetura/textos.md.

export const home = {
  question: 'O que você precisa?',
  placeholder: 'Ex.: preciso de uma faxina',
  search: 'Buscar',
  /** Under the field when "Buscar" is tapped with nothing to look for. */
  missing: 'Escreva o que você precisa. Ex.: preciso de uma faxina',
  suggestions: 'Sugestões',
  shortcutsTitle: 'Comece por aqui',
  work: 'Quero trabalhar',
  all: 'Ver todos os serviços',
  /** While the launch cell is on (config/launchCell.ts): where it starts, and what is still to come. */
  cellTitle: 'Começamos por aqui',
  cellPlace: 'Em Vila Mariana, Saúde e Moema.',
  cellSomePlace: 'Em alguns bairros de São Paulo.',
  soon: 'Outros serviços: em breve',
  soonHelp: 'Escolha o serviço e entre na lista de espera.',
  city: 'Serviços na cidade de São Paulo',
  otherCity: 'Não é de São Paulo? Por enquanto atendemos só aqui.',
  ongoingTitle: 'Em andamento',
  ongoingKinds: { pedido: 'Pedido', atendimento: 'Serviço' },
  /** The one action of the "Em andamento" card. */
  ongoingAction: {
    accepted: 'Ver o combinado',
    completed: 'Confirmar que foi feito',
    disputed: 'Ver o problema',
    pedido: 'Ver meu pedido',
    resposta: 'Ver quem respondeu',
    atendimento: 'Ver o serviço',
  },
  ongoingAll: 'Ver todos os meus serviços',
} as const;
