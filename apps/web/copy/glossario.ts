// One name for each thing, in every new screen (plan FD-04). `evitar` lists the words the old screens use for the same
// thing; new texts use `nome`. Reviewers check new copy against this list; copy/termos-proibidos.ts is enforced by test.

export const GLOSSARIO = {
  pedido: { nome: 'pedido', significa: 'o que a cliente pede: o serviço, onde e quando', evitar: ['solicitação', 'demanda', 'chamado'] },
  proposta: { nome: 'proposta', significa: 'a resposta de quem trabalha a um pedido, com preço', evitar: ['lance', 'cotação', 'orçamento enviado'] },
  atendimento: { nome: 'atendimento', significa: 'o serviço combinado, com dia e hora', evitar: ['agendamento', 'contratação', 'reserva'] },
  profissional: { nome: 'profissional', significa: 'quem faz o serviço', evitar: ['prestador', 'fornecedor', 'parceiro'] },
  corrida: { nome: 'corrida', significa: 'uma viagem de carro pedida no app', evitar: ['trecho', 'deslocamento', 'perna'] },
  motorista: { nome: 'motorista', significa: 'quem dirige na corrida', evitar: ['condutor', 'parceiro'] },
  pagamento: { nome: 'pagamento', significa: 'o Pix ou outro meio que a cliente paga no app', evitar: ['cobrança', 'transação', 'split'] },
  aviso: { nome: 'aviso', significa: 'mensagem que o app manda no celular ou por e-mail', evitar: ['notificação', 'push', 'alerta'] },
} as const;

export type Termo = keyof typeof GLOSSARIO;
