// "Clientes" (/pro/clientes on the simple screens): the people the professional works for. Convention in
// docs/arquitetura/textos.md.

export const clientes = {
  nenhum: 'Você ainda não tem clientes aqui',
  nenhumTexto: 'Quem fecha um serviço pelo WorkEasy entra aqui sozinho. Você também pode colocar os seus.',
  novo: 'Colocar um cliente',
  mudar: 'Mudar os dados',
  mudarDe: (nome: string) => `Mudar os dados de ${nome}`,

  nome: 'Nome do cliente',
  celular: 'Celular com DDD (opcional)',
  maisDica: 'E-mail, CPF e anotações',
  email: 'E-mail (opcional)',
  cpf: 'CPF do cliente (só para cobrar por aqui)',
  cpfDica: 'Se for empresa, escreva o CNPJ.',
  cpfDele: 'Este cliente tem conta no WorkEasy. Você não pode mudar o CPF dele.',
  anotacoes: 'Anotações (opcional)',
  anotacoesDica: 'O cliente não vê. Não escreva nada sobre a saúde dele.',
  faltaNome: 'Escreva o nome do cliente.',
  celularErrado: 'Confira o número. Escreva o DDD e o celular.',
  emailErrado: 'Confira o e-mail. Por exemplo: nome@exemplo.com.',
  cpfErrado: 'Confira o número. O CPF tem 11 números e o CNPJ tem 14.',
  salvar: 'Salvar o cliente',
  salvando: 'Salvando…',
  cancelar: 'Cancelar',
  salvo: (nome: string) => `Pronto. Os dados de ${nome} estão salvos.`,

  marcar: 'Marcar atendimento',
  orcamento: 'Fazer orçamento',
  peloWorkEasy: 'Veio pelo WorkEasy. Quem marca o horário é o cliente, aqui no site.',
  historico: (quantos: number) => `O que vocês já combinaram (${quantos})`,
  atendimento: (dia: string, trabalho: string, valor: string, situacao: string) => `${dia}: ${trabalho}, ${valor}. ${situacao}.`,
  orcamentoDe: (dia: string, titulo: string, valor: string, situacao: string) => `${dia}: orçamento “${titulo}”, ${valor}. ${situacao}.`,
  ultimos: (mostrados: number) => `Só os ${mostrados} mais novos aparecem aqui.`,

  apagar: 'Apagar este cliente',
  apagarPergunta: 'Apagar este cliente da sua lista?',
  apagarSim: 'Sim, apagar',
  apagado: 'Pronto. O cliente foi apagado.',
  naoApaga: 'Este cliente não pode ser apagado. Ele já tem atendimento ou orçamento com você.',

  procurar: 'Procurar pelo nome ou celular',
  ninguem: 'Nenhum cliente com esse nome ou celular.',
  baixar: 'Baixar a lista de clientes',
} as const;
