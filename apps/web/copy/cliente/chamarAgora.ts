// Texts of "call now" for who needs the service (plan SC-12): the choice in the guided request and the live call in
// the request screen. Convention in docs/arquitetura/textos.md. No promise that someone accepts.

const pessoas = (n: number) => (n === 1 ? '1 profissional avisado' : `${n} profissionais avisados`);

export const chamarAgora = {
  opcao: 'Agora',
  confirmar: 'Confira e chame',
  faixa: (de: string, ate: string) => (de === ate ? `O serviço custa ${de}.` : `O serviço custa de ${de} a ${ate}.`),
  comoFunciona: 'Avisamos quem está livre no bairro. A primeira pessoa que aceitar fica com o serviço.',
  semNinguem: 'Ninguém está livre agora. Você pode enviar o pedido e receber propostas.',
  chamar: 'Chamar agora',
  entrarChamar: 'Entrar e chamar',

  chamando: 'Chamando profissionais…',
  avisados: (n: number) => `${pessoas(n)}.`,
  ate: (hora: string) => `A chamada termina às ${hora}.`,
  semAceite: 'Ninguém aceitou a chamada',
  naoChamou: 'Não deu para chamar agora',
  segueAberto: 'O seu pedido continua aberto para propostas. Não precisa escrever de novo.',
  aceitou: (nome: string) => `${nome} aceitou`,
  chega: (hora: string) => `Chega até ${hora}.`,
  preco: (valor: string) => `Preço: ${valor}.`,
  falta: 'Agora informe o endereço e pague.',
  abrir: 'Abrir o atendimento',
} as const;
