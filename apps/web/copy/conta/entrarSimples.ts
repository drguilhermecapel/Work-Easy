// Texts of the sign-in in one question per screen (pages/conta/EntrarSimples.tsx, plan SC-04 and DD237).

export const entrarSimples = {
  ask: { email: 'Qual é o seu e-mail?', phone: 'Qual é o seu celular?' },
  how: 'Serve para entrar e para criar a conta. Você recebe um código de 6 números. Não tem senha.',
  /** What the sign-in is for, when the person came from something to finish. */
  waiting: {
    pedido: 'Falta só entrar para enviar o seu pedido.',
    cadastro: 'Falta só entrar para criar o seu cadastro.',
    corrida: 'Falta só entrar para continuar a sua corrida.',
  },
  channelGroup: 'Receber o código por',
  channels: { email: 'E-mail', phone: 'Celular' },
  example: { email: 'seunome@gmail.com', phone: '(11) 98765-4321' },
  missing: { email: 'Digite o seu e-mail.', phone: 'Digite o seu celular com DDD.' },
  incompleteEmail: 'Falta uma parte do e-mail. Exemplo: seunome@gmail.com',
  smsNote: 'Se o código não chegar pelo celular, entre pelo e-mail.',
  /** "Você quis dizer <e-mail>?" The address goes in bold between the two pieces. */
  didYouMean: ['Você quis dizer', '?'],
  fix: 'Sim, corrigir',
  keep: 'Não, está certo',
  send: 'Receber código',
  sending: 'Enviando…',
  codeTitle: 'Digite o código',
  /** "Abra o seu e-mail <contato> e copie os 6 números." The contact goes in bold between the two pieces. */
  whereToLook: {
    email: ['Abra o seu e-mail', 'e copie os 6 números.'],
    phone: ['Abra as mensagens do celular', 'e copie os 6 números.'],
  },
  shortCode: 'O código tem 6 números. Confira se faltou algum.',
  wrongCode: 'Esse código não serviu. Digite o código mais novo que você recebeu.',
  verify: 'Entrar',
  verifying: 'Entrando…',
  notFound: { email: 'Não achou? Olhe também no spam.', phone: 'Não achou? Espere um pouco.' },
  resendIn: (seconds: number) => `Você pode pedir outro código em ${seconds} s.`,
  resend: 'Pedir outro código',
  resent: 'Mandamos outro código. Use o mais novo.',
  correct: { email: 'E-mail errado? Corrigir', phone: 'Número errado? Corrigir' },
  help: 'Não consigo entrar. Falar com uma pessoa',
  helpMessage: 'Olá! Não estou conseguindo entrar no WorkEasy.',
  signedIn: 'Pronto, você entrou.',
} as const;
