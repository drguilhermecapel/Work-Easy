// Apart from tela.ts, so that these texts load only with the steps that show them.

/** Plan CP-09: the trip shown by a link, and the emergency button. */
export const compartilhar = {
  botao: 'Compartilhar viagem',
  denovo: 'Enviar o link de novo',
  preparando: 'Preparando o link…',
  explica: 'Quem abrir o link vê o motorista, o carro e a região. Não precisa de conta.',
  titulo: 'Minha viagem',
  texto: 'Acompanhe minha viagem na WorkEasy. O link vale por até 1 hora.',
  enviado: 'Pronto. Quem abrir o link acompanha a viagem.',
  copiado: 'Link copiado. Cole na conversa com quem vai acompanhar.',
  cancelado: 'O link está pronto. Toque de novo para enviar.',
  copie: 'Copie este link e envie para quem vai acompanhar:',
  ate: (hora: string) => `O link para de funcionar às ${hora}, ou quando a viagem acabar.`,
  parar: 'Parar de compartilhar',
  parou: 'Ninguém mais vê sua viagem pelo link.',
} as const;

export const emergencia = {
  botao: 'Emergência',
  ligar: (numero: string) => `Ligar para ${numero}`,
  explica: 'A ligação é gratuita. Diga onde você está e a placa do carro.',
  ensaio: 'Corrida de teste: aqui aparece o botão para ligar.',
  carregando: 'Abrindo as opções de segurança…',
} as const;
