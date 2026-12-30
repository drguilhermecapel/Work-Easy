// Texts of the public page of a professional (pages/publico/PaginaPrestador.tsx, DD237): the address they send to
// clients, and where "Chamar de novo" leads. Convention in docs/arquitetura/textos.md.

export const paginaProfissional = {
  bairro: (nome: string) => `${nome}, São Paulo`,
  principal: 'Profissão principal',
  tambem: 'Também faz',
  agendar: 'Agendar',
  outros: 'Pedir a outros profissionais',
  pedir: 'Pedir este serviço',
  pedirAjuda: 'O pedido vai para quem faz este serviço em São Paulo e região.',

  servicos: 'Serviços e preços',
  semServicos: 'Os preços ainda não estão aqui. Faça um pedido e veja o preço antes de escolher.',
  duracao: (tempo: string) => `Leva cerca de ${tempo}`,

  avaliacoes: 'Avaliações',
  nota: (media: string, total: number) => `${media} em ${total} ${total === 1 ? 'avaliação' : 'avaliações'}`,
  semAvaliacoes: 'Ainda não há avaliações.',
  semNotaPublica: 'Nesta profissão, as avaliações não aparecem para outras pessoas.',

  registroAjuda: 'Informado: o profissional declarou. Confirmado: a nossa equipe conferiu.',

  horarios: 'Horários de atendimento',
  horariosAjuda: 'Os horários livres de cada dia aparecem ao agendar.',
  denuncia: 'Denunciar ou bloquear',
  denunciarPerfil: 'Denunciar este perfil',
  denunciarAvaliacao: 'Denunciar esta avaliação',
  bloquear: 'Bloquear este profissional',
  bloquearConsequencia: (nome: string) =>
    `${nome} deixa de aparecer nas suas buscas e não recebe os seus pedidos. Serviços já combinados não mudam.`,

  naoEncontrado: 'Página não encontrada',
  naoEncontradoAjuda: 'Não achamos um profissional neste endereço. O link pode ter mudado.',
  demoTitulo: 'Páginas de profissionais ainda não disponíveis',
  demoTexto: 'Nesta versão de demonstração, os profissionais mostrados são fictícios e não têm página própria.',
} as const;
