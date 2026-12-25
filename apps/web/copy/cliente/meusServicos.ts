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
  para: (dia: string) => `Para ${dia}`,
  quantoAntes: 'O quanto antes',
  /** Without a day for the service, the day the request was made. */
  pedidoEm: (data: string) => `Pedido em ${data}`,
  esperando: 'Esperando resposta',
  respostas: (n: number) => (n === 1 ? '1 resposta' : `${n} respostas`),
  semResposta: 'Encerrado sem resposta',
  escolher: 'Ver e escolher',
  /** What the person does next, per service that needs them. */
  next: {
    accepted: 'Ver o combinado',
    completed: 'Confirmar que foi feito',
    disputed: 'Ver o problema',
  },
  emptyTitle: 'Você ainda não pediu nenhum serviço',
  emptyText: 'Quando você pedir um, ele aparece aqui.',
  demoTitle: 'Meus serviços ainda não disponível',
  demoText: 'Nesta versão de demonstração, os pedidos não ficam guardados no app.',
} as const;
