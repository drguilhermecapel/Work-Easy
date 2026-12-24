// Texts of taking the balance to an own Pix key (plan QT-12). Convention in docs/arquitetura/textos.md.

export const receber = {
  titulo: 'Disponível para receber',
  guardado: (valor: string) => `${valor} ficam guardados até você concluir o serviço.`,
  nada: 'Quando um valor ficar livre, ele aparece aqui.',
  botao: 'Receber no meu Pix',
  confirmar: (valor: string) => `Enviar ${valor}`,
  confira: 'Confira antes de enviar',
  vai: (valor: string, chave: string) => `Vamos enviar ${valor} para a chave ${chave}.`,
  tarifa: 'O banco pode descontar uma tarifa desse valor.',
  voltar: 'Agora não',
  trocar: 'Trocar a chave Pix',
  chave: {
    titulo: 'Qual é a sua chave Pix?',
    tipo: 'Tipo da chave',
    tipos: { cpf: 'CPF', phone: 'Celular', email: 'E-mail', random: 'Chave aleatória', cnpj: 'CNPJ' },
    campo: 'Chave Pix',
    aviso: 'Use uma chave no seu nome. Guardamos para as próximas vezes.',
    invalida: 'Confira a chave: ela não combina com o tipo escolhido.',
    guardar: 'Guardar a chave',
    espera: (dia: string) => `Por segurança, a chave nova vale a partir de ${dia}.`,
  },
  andamento: (valor: string, chave: string) => `Enviando ${valor} para a chave ${chave}. Você não precisa pedir de novo.`,
  pago: (valor: string, chave: string, dia: string) => `${valor} enviados para a chave ${chave} em ${dia}.`,
  falhou: {
    key: 'O banco não aceitou a sua chave Pix. Confira a chave e tente de novo.',
    refused: 'O pedido não foi aceito. O valor continua na sua conta.',
    returned: 'O dinheiro voltou para a sua conta. Confira a chave e tente de novo.',
    not_sent: 'O pedido não chegou a sair. O valor continua na sua conta.',
  },
  ajuda: 'Falar com uma pessoa',
  previsto: (dia: string) => `Previsto para ${dia}.`,
} as const;
