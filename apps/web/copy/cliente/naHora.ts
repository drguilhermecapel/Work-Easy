// Texts of booking at once, for a closed price and a real hour (plan SC-11): the options inside the guided request,
// the same choice in /agendar, and the provider's switch in "Serviços e preços".

export const naHora = {
  procurando: 'Procurando quem tem horário livre…',
  titulo: 'Escolha um horário e pronto',
  ajuda: 'Você vê o preço agora e já sai com o atendimento confirmado.',
  semNota: 'Ainda sem avaliações',
  nota: (media: string, total: number) => `Nota ${media} (${total})`,
  preco: (valor: string, duracao: string) => `${valor} · ${duracao}`,
  escolher: (nome: string, dia: string, hora: string) => `${nome}, ${dia}, às ${hora}`,
  propostas: 'Prefiro receber propostas',
  confirmar: 'Confira e agende',
  resumo: { servico: 'Serviço', quem: 'Com', quando: 'Quando', preco: 'Preço' },
  quando: (dia: string, inicio: string, fim: string) => `${dia}, das ${inicio} às ${fim}`,
  depois: 'O horário fica confirmado agora. Depois você informa o endereço e paga.',
  agendar: 'Agendar',
  agendando: 'Agendando…',
  entrarAgendar: 'Entrar e agendar',
  outro: 'Escolher outro horário',

  pagina: {
    bairro: 'Em que bairro é o serviço?',
    resumo: (preco: string) => `O preço é ${preco}, pelo serviço todo.`,
    aviso: 'Este serviço é confirmado na hora, com pelo menos 2 horas de antecedência.',
    feito: 'Atendimento confirmado.',
    feitoAjuda: 'Abra o atendimento para informar o endereço e pagar.',
  },

  profissional: {
    rotulo: 'Confirmar agendamentos automaticamente',
    ajuda: 'O cliente escolhe um horário livre da sua agenda e o atendimento já nasce confirmado, sem você aceitar.',
    falta: 'Para usar, informe a duração e um preço único, que valha pelo serviço todo.',
    selo: 'Confirma na hora',
  },
} as const;
