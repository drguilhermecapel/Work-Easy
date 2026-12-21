// Texts that the simple sign-in (plan SC-04, ui_journeys.cliente) adds to pages/conta/Entrar.tsx.

export const entrarSimples = {
  /** "Falta só entrar para enviar seu pedido de <serviço>." The service name goes between the two pieces. */
  contextBefore: 'Falta só entrar para enviar seu pedido de',
  contextAfter: '.',
  missingContact: { email: 'Digite seu e-mail.', phone: 'Digite seu celular com DDD.' },
  missingTerms: 'Marque esta caixa para continuar.',
  missingAge: 'Marque esta caixa para continuar.',
  smsNote: 'Se o código não chegar pelo celular, entre pelo e-mail.',
  resendWait: (seconds: number) => `Não chegou? Enviar de novo em ${seconds} s`,
  resendNow: 'Não chegou? Enviar de novo',
  readTerms: 'Ler os Termos de Uso',
  readPrivacy: 'Ler a Política de Privacidade',
  termsTitle: 'Termos de Uso',
  privacyTitle: 'Política de Privacidade',
  loading: 'Carregando o texto…',
} as const;
