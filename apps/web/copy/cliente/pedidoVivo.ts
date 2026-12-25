// Texts of the request on the simple screens (pages/cliente/PedidoAoVivo.tsx and, in components/cliente, RequestLiveStatus,
// RequestAnswers and EditRequestForm, plan SC-06).
// Convention in docs/arquitetura/textos.md. No promise of a deadline (test/claims-guard.test.ts).

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const pedidoVivo = {
  contou: 'O que você contou',

  linhaTitulo: 'Como está o seu pedido',
  enviado: 'Pedido enviado',
  avisados: (n: number) => `${n} ${plural(n, 'profissional avisado', 'profissionais avisados')}`,
  jaAparece: 'Já aparece para quem atende no seu bairro',
  esperando: 'Esperando resposta',
  primeira: 'A primeira resposta chegou',
  aparece: 'Quando alguém responder, aparece aqui.',
  abertoAte: (data: string) => `Fica aberto para respostas até ${data}.`,

  /** `bairro` is empty when the list of bairros did not load. */
  semOfertaTitulo: (bairro: string) => `Ainda não temos ninguém para este serviço ${bairro ? `em ${bairro}` : 'no seu bairro'}.`,
  semOfertaTexto: (data: string) =>
    `O seu pedido está guardado até ${data}. Se alguém começar a atender aí antes disso, a resposta aparece aqui.`,
  pessoa: 'Falar com uma pessoa',
  pessoaMensagem: (servico: string, bairro: string) => `Olá! Fiz um pedido de ${servico}${bairro ? ` em ${bairro}` : ''} e ainda não tive resposta.`,

  diaJaFoi: 'O dia que você escolheu já passou.',
  outroDia: 'Escolher outro dia',

  semRespostaTitulo: 'Ainda sem resposta',
  reavisar: 'Avisar mais profissionais',
  reavisando: 'Avisando…',
  reavisados: (n: number) =>
    n > 0
      ? `Avisamos mais ${n} ${plural(n, 'profissional', 'profissionais')}.`
      : 'Não há outros profissionais para avisar agora. Tente de novo amanhã.',

  ninguemRespondeu: 'Ninguém respondeu a tempo. O pedido foi encerrado.',
  ninguemEscolhido: 'O pedido foi encerrado antes de você escolher uma resposta.',
  pedirDeNovo: 'Pedir de novo',
  voceCancelou: 'Você cancelou este pedido.',
  outroPedido: 'Fazer outro pedido',
  escolhido: (nome: string) => (nome ? `Você escolheu ${nome}.` : 'Você já escolheu o profissional.'),

  respostasTitulo: (n: number) => `${plural(n, 'Resposta recebida', 'Respostas recebidas')} (${n})`,
  escolher: 'Escolher',
  cartao: {
    semNome: 'Profissional',
    conferido: (data: string) => `Cadastro conferido pela equipe em ${data}`,
    antecedentes: (data: string) => `Antecedentes conferidos em ${data}`,
    registro: 'Registro profissional conferido',
    nota: (media: string, n: number) => `Nota ${media} (${n} ${plural(n, 'avaliação', 'avaliações')})`,
    semNota: 'Ainda sem avaliações',
    pagina: 'Ver página do profissional',
    aPartir: (dia: string) => `Pode ir a partir de ${dia}.`,
    vale: (data: string) => `Esta resposta vale até ${data}.`,
    venceu: (data: string) => `Esta resposta valia até ${data} e não pode mais ser escolhida.`,
    desistiu: 'Esta pessoa desistiu.',
  },

  mais: 'Mais opções',
  editar: 'Editar pedido',
  cancelar: 'Cancelar pedido',
  cancelarTitulo: 'Cancelar este pedido?',
  cancelarTexto: 'O pedido deixa de aparecer para os profissionais. Você pode fazer outro quando quiser.',
  cancelarSim: 'Sim, cancelar',
  cancelarNao: 'Voltar',

  editarTitulo: 'Editar pedido',
  dia: 'Qual dia?',
  diaFica: (quando: string) => `Sem escolher um dia, fica como está: “${quando}”.`,
  diaPassou: 'Este dia já passou. Escolha outro.',
  periodo: 'Período',
  urgente: 'É urgente',
  descricaoTravada: 'Já chegou resposta, então o que você contou não muda mais.',
  /** In the place of words too short to be a request on their own; the day has its own field. */
  descricaoCurta: (servico: string, bairro: string) => `Pedido de ${servico}${bairro ? ` em ${bairro}` : ''}.`,
  salvar: 'Salvar mudanças',
  salvando: 'Salvando…',
  voltar: 'Voltar',
  /** The file of a part of the page (choosing the time, editing) did not arrive. */
  semParte: 'Não deu para carregar. Confira sua internet.',
  salvo: 'Pedido atualizado.',
} as const;
