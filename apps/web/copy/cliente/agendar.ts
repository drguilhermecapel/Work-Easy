// Texts of booking an hour with one professional (pages/publico/Agendar.tsx, DD237): which service, when, then one
// screen to confirm. Convention in docs/arquitetura/textos.md; the words of a booking confirmed at once are in naHora.ts.

export const agendar = {
  titulo: (nome: string) => `Agendar com ${nome}`,

  servico: 'Qual serviço?',
  opcao: (preco: string, duracao: string | null) => (duracao ? `${preco}. Leva cerca de ${duracao}.` : preco),

  quando: 'Que dia e hora?',
  lotado: 'Não achamos horário livre nos próximos 14 dias.',
  outros: 'Pedir a outros profissionais',

  confira: 'Confira e envie',
  resumo: { servico: 'Serviço', quando: 'Quando', preco: 'Preço' },
  precoInicial: (preco: string) => `A partir de ${preco}`,
  precoAjuda: 'O valor final você combina com o profissional.',
  recado: 'Quer deixar um recado? (opcional)',
  bairro: 'Em que bairro vai ser? (opcional)',
  faltaBairro: 'Diga onde vai ser o serviço.',
  bairroPelaMetade: 'Toque no bairro na lista, ou apague o que escreveu.',
  aceite: (nome: string) => `Você pede o horário e ${nome} responde se pode.`,
  pedir: 'Pedir este horário',
  entrarPedir: 'Entrar e pedir',
  enviado: 'Pronto. Abrindo…',
  entrarAviso: 'Para enviar, você entra ou cria a sua conta. Depois volta para esta tela, com tudo preenchido.',

  semAgenda: 'Este profissional ainda não abriu a agenda.',
  semAgendaAjuda: 'Você pode fazer um pedido e receber respostas de outros profissionais.',
  pedirServico: 'Pedir um serviço',

  naoEncontrado: 'Profissional não encontrado',
  naoEncontradoAjuda: 'Não achamos um profissional neste endereço. O link pode ter mudado.',
  demoTitulo: 'Agendamento online ainda não disponível',
  demoTexto: 'Nesta versão de demonstração, não é possível agendar horários de verdade.',
} as const;
