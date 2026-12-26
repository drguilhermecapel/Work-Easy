// Texts of the booking screen in the new journey (components/cliente/ClientBooking.tsx, BookingProgress.tsx and
// FinishAndReview.tsx, plan SC-10 and DD237). Convention in docs/arquitetura/textos.md; the words a client reads are the ones
// of the glossary below, checked by test/web/glossario-cliente.test.ts. No promise of a deadline.

import type { BookingStatus } from '../../services/bookings';

/** One name per idea, for the client (plan SC-10, item 5). */
export const glossarioCliente = {
  pedido: 'Pedido',
  proposta: 'Proposta',
  combinado: 'Serviço combinado',
  pagamento: 'Pagamento',
  confirmar: 'Confirmar que foi feito',
  problema: 'Tive um problema',
} as const;

/** The status a client reads: at most 8 labels (plan SC-10). */
export const situacaoCliente: Record<BookingStatus, string> = {
  requested: 'Esperando o profissional',
  accepted: 'Combinado',
  paid: 'Pago',
  in_progress: 'Em andamento',
  completed: 'Feito, falta confirmar',
  released: 'Concluído',
  canceled: 'Cancelado',
  disputed: 'Com problema',
};

/** What happened, one line per change, for the client. */
const historico: Record<BookingStatus, string> = {
  requested: 'Horário pedido',
  accepted: 'Combinado',
  paid: 'Pago',
  in_progress: 'O profissional começou',
  completed: 'Feito',
  released: 'Confirmado por você',
  canceled: 'Cancelado',
  disputed: 'Problema enviado',
};

export const atendimento = {
  voltarLista: 'Meus serviços',
  verPagina: 'Ver a página do profissional',
  recado: 'Recado',
  motivo: 'Motivo',
  informarEndereco: 'Informar o endereço',
  revisarTitulo: 'Você pediu para mudar o horário',
  revisarTexto: 'O horário acima vale até vocês combinarem outro.',
  semPagarAqui: 'O pagamento deste serviço é combinado direto com o profissional.',
  transporte: 'Transporte do profissional',

  etapasTitulo: 'Como está o serviço',
  historico,
  etapas: ['Combinado', 'Pago', 'Em andamento', 'Feito', 'Avaliado'] as const,
  etapaAtual: 'etapa atual',
  etapaFeita: 'feita',

  esperando: 'O profissional ainda vai responder. Esta tela mostra quando ele aceitar.',
  pago: 'Pagamento feito. Agora é esperar o dia combinado.',
  andamento: 'O profissional começou o serviço.',
  cancelado: 'Este serviço foi cancelado.',
  pedirDeNovo: 'Pedir de novo',
  comProblema: 'Este serviço está com um problema em aberto. Para dar ou pedir notícias, fale com uma pessoa.',

  foiFeitoTitulo: 'O serviço foi feito?',
  foiFeitoTexto: 'O profissional marcou o serviço como feito. Confirme se está tudo certo.',
  // Only with the payment kept (DD240): the answer moves the money and has no way back
  foiFeitoRetido: 'O seu pagamento está guardado com o WorkEasy. Quando você confirmar, enviamos a parte do profissional. Depois disso, não dá para voltar atrás por aqui.',
  foiFeitoPrazo: (quando: string) => `Se você não responder até ${quando}, enviamos o pagamento ao profissional.`,
  sim: 'Sim, foi feito',
  confirmando: 'Confirmando…',
  problema: glossarioCliente.problema,
  problemaTexto: 'Conte o que aconteceu. A equipe vai olhar o caso.',
  problemaRotulo: 'O que aconteceu?',
  problemaFalta: 'Conte em poucas palavras o que aconteceu.',
  problemaEnviar: 'Enviar o problema',
  problemaEnviando: 'Enviando…',
  problemaPrazo: 'O prazo de 7 dias para avisar um problema por aqui terminou. Fale com uma pessoa.',
  problemaAntes: 'Algo deu errado? Fale com uma pessoa e diga o número deste serviço.',
  numero: (numero: string) => `Número do serviço: ${numero}.`,
  pessoa: 'Falar com uma pessoa',
  pessoaMensagem: (servico: string, numero: string) => `Olá! Tive um problema com o serviço de ${servico}, número ${numero}.`,
  sac: 'Atendimento ao cliente',
  voltar: 'Voltar',

  avaliarTitulo: 'Como foi o serviço?',
  concluidoTitulo: 'Serviço concluído',
  comentario: 'Quer contar mais? (opcional)',
  notaFalta: 'Toque em uma estrela: 1 é ruim, 5 é ótimo.',
  enviar: 'Enviar nota',
  enviando: 'Enviando…',
  suaNota: 'A sua nota',
  obrigado: 'Obrigado pela sua nota.',
  notaEnviada: 'Nota enviada.',
  notaPrivada: 'Nesta profissão, a nota não aparece para outras pessoas: só você e o profissional veem.',
  semAvaliar: 'Não dá para dar nota a este serviço, porque ele não foi confirmado por você nem pago pelo app.',
  chamarDeNovo: 'Chamar de novo',

  cancelar: 'Cancelar o serviço',
  cancelarTitulo: 'Cancelar este serviço?',
  cancelarConsequencia: {
    requested: 'O pedido é cancelado e você não paga nada.',
    accepted: 'O app manda um aviso ao profissional, mas ele pode demorar a ver. Fale com ele também. Se há um Pix aberto, não pague mais o código.',
  } as Partial<Record<BookingStatus, string>>,
  cancelarMotivo: 'Motivo (opcional)',
  cancelarPixAberto: 'Não conseguimos desligar o Pix aberto. Não pague o código antigo.',
  cancelarSim: 'Sim, cancelar',
  cancelarNao: 'Não, manter',
  cancelado2: 'Serviço cancelado.',
  confirmado: 'Pronto, serviço confirmado.',
  problemaFeito: 'Problema enviado. A equipe vai olhar o caso.',
} as const;
