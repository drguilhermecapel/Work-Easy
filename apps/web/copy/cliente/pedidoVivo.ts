// Texts of the live wait of a request (components/cliente/RequestLiveStatus.tsx, plan SC-06).
// Convention in docs/arquitetura/textos.md. No promise of a deadline (test/claims-guard.test.ts).

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const pedidoVivo = {
  linhaTitulo: 'Como está o seu pedido',
  enviado: 'Pedido enviado',
  avisando: 'Avisando profissionais da região',
  avisados: (n: number) => `${n} ${plural(n, 'profissional avisado', 'profissionais avisados')}`,
  esperando: 'Esperando a primeira resposta',
  primeira: 'A primeira resposta chegou',
  atualiza: 'Esta tela se atualiza sozinha enquanto estiver aberta.',
  abertoAte: (data: string) => `Fica aberto para respostas até ${data}.`,

  semOfertaTitulo: (servico: string, bairro: string) => `Ainda não temos profissional de ${servico} em ${bairro}`,
  semOfertaTexto: 'Seu pedido continua aberto. Quando alguém começar a atender aqui, ele aparece para essa pessoa.',
  avisarMe: 'Avise-me quando houver',
  avisarMeFeito: 'Anotado. Você está na lista de espera deste bairro.',
  pessoa: 'Falar com uma pessoa',
  pessoaMensagem: (servico: string, bairro: string) => `Olá! Fiz um pedido de ${servico} em ${bairro} e ainda não tive resposta.`,

  semRespostaTitulo: 'Ainda sem resposta',
  semRespostaTexto: 'Você pode avisar mais profissionais, mudar o pedido ou falar com uma pessoa.',
  reavisar: 'Avisar mais profissionais',
  reavisando: 'Avisando…',
  reavisados: (n: number) =>
    n > 0
      ? `Avisamos mais ${n} ${plural(n, 'profissional', 'profissionais')}.`
      : 'Não há outros profissionais para avisar agora. Tente de novo amanhã.',

  respostasTitulo: (n: number) => `${plural(n, 'Resposta recebida', 'Respostas recebidas')} (${n})`,
  escolher: 'Escolher',
  cartao: {
    conferido: (data: string) => `Cadastro conferido pela equipe em ${data}`,
    antecedentes: (data: string) => `Antecedentes conferidos em ${data}`,
    registro: 'Registro profissional conferido',
    nota: (media: string, n: number) => `Nota ${media} (${n} ${plural(n, 'avaliação', 'avaliações')})`,
    semNota: 'Ainda sem avaliações',
    pagina: 'Ver página do profissional',
  },

  mais: 'Mais opções',
  editar: 'Editar pedido',
  cancelar: 'Cancelar pedido',
  cancelarTitulo: 'Cancelar este pedido?',
  cancelarTexto: 'Quem foi avisado deixa de ver o pedido. Você pode fazer outro quando quiser.',
  cancelarSim: 'Sim, cancelar',
  cancelarNao: 'Voltar',
  cancelado: 'Pedido cancelado.',

  editarTitulo: 'Editar pedido',
  descricao: 'O que você precisa',
  descricaoTravada: 'Já chegou resposta, então a descrição não muda mais. O dia e a urgência ainda mudam.',
  dia: 'Qual dia?',
  periodo: 'Período',
  urgente: 'É urgente',
  salvar: 'Salvar mudanças',
  salvando: 'Salvando…',
  voltar: 'Voltar',
  salvo: 'Pedido atualizado.',
} as const;
