// The proposal form and the list of sent proposals, shared by the old and the new request screens (plan QT-09).

export const proposta = {
  enviar: 'Enviar proposta',
  enviando: 'Enviando…',
  cancelar: 'Cancelar',
  preco: (moeda: string) => `Seu preço (${moeda})`,
  precoInvalido: 'Informe o preço em reais, por exemplo 180,00.',
  validade: 'Proposta válida até (opcional)',
  disponivel: 'Posso ir a partir de (opcional)',
  comissao: (comissao: string, recebe: string) =>
    `Comissão prevista de ${comissao}. Você recebe ${recebe}. O Work Easy cobre as tarifas do pagamento.`,
  mensagem: 'Mensagem para o cliente (opcional)',
  mensagemDica: 'Diga o que está incluso e quando você pode ir. Não coloque telefone ou e-mail.',

  enviadas: 'Propostas enviadas',
  nenhuma: 'Você ainda não enviou propostas.',
  enviadaEm: (dia: string) => `Enviada em ${dia}`,
  validaAte: (dia: string) => `Válida até ${dia}`,
  irAPartirDe: (dia: string) => `Você pode ir a partir de ${dia}`,
  escolhida: 'O cliente escolheu a sua proposta.',
  verAgenda: 'Ver na agenda',
  retirar: 'Retirar proposta',
  retirarPergunta: 'Retirar esta proposta?',
  retirarSim: 'Sim, retirar',
} as const;
