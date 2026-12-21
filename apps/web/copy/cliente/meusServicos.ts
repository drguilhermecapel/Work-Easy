// Texts of "Meus serviços" (pages/cliente/MeusServicos.tsx, plan SC-01): one list of the person's requests and
// services, what needs them first.

export const meusServicos = {
  title: 'Meus serviços',
  newRequest: 'Pedir um serviço',
  groups: {
    voce: 'Precisa de você',
    andamento: 'Em andamento',
    encerrado: 'Encerrados',
  },
  kinds: { pedido: 'Pedido', atendimento: 'Serviço' },
  /** What the person does next, per item that needs them. */
  next: {
    accepted: 'Pagar para confirmar',
    completed: 'Confirmar e avaliar',
    disputed: 'Ver a contestação',
  },
  emptyTitle: 'Você ainda não pediu nenhum serviço',
  emptyText: 'Conte o que precisa e profissionais do seu bairro respondem aqui.',
  demoTitle: 'Meus serviços ainda não disponível',
  demoText: 'Nesta versão de demonstração, os pedidos não ficam guardados no app.',
  timeZoneNote: 'Horários no fuso de Brasília.',
} as const;
