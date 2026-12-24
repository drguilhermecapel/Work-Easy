// Texts of the sign-in screen (pages/conta/Entrar.tsx). Convention in docs/arquitetura/textos.md: one module per
// screen, stable keys, no sentence built by concatenation, no formatted date or value inside a text.

export const entrar = {
  title: 'Entrar',
  demoTitle: 'Login ainda não disponível',
  demoLines: [
    'Esta versão é uma demonstração: não há contas reais e nada do que você digita é armazenado.',
    'Para ver as telas de cliente, prestador e médico, use o seletor de papel no menu.',
  ],
  consentFailed:
    'Você entrou, mas não conseguimos registrar o aceite dos Termos de Uso e da Política de Privacidade. Sem esse registro, não é possível continuar.',
  consentRetry: 'Tentar registrar de novo',
  consentRetrying: 'Registrando…',
  signOut: 'Sair da conta',
  intro: 'Receba um código de 6 dígitos para entrar ou criar sua conta. Não há senha.',
  channelGroup: 'Receber o código por',
  channels: { email: 'E-mail', phone: 'Celular' },
  contactLabel: { email: 'Seu e-mail', phone: 'Seu celular com DDD' },
  contactPlaceholder: { email: 'voce@exemplo.com', phone: '(11) 98765-4321' },
  phoneHint: 'Informe DDD e número, por exemplo (11) 98765-4321.',
  smsNote: 'O envio por SMS depende do provedor de SMS configurado na plataforma. Se o código não chegar, entre pelo e-mail.',
  // The terms sentence has two links in the middle; the pieces stay together here, in reading order
  termsBefore: 'Li e aceito os',
  termsLink: 'Termos de Uso',
  termsMiddle: 'e a',
  privacyLink: 'Política de Privacidade',
  termsAfter: '.',
  age: 'Declaro que tenho 18 anos completos.',
  send: 'Enviar código',
  sending: 'Enviando…',
  // "Enviamos um código de 6 dígitos para <contato>." The contact is shown in bold between the two pieces
  sentBefore: 'Enviamos um código de 6 dígitos para',
  sentAfter: '.',
  spamHint: 'Confira também a caixa de spam.',
  codeLabel: 'Código',
  resent: 'Enviamos um novo código.',
  verify: 'Entrar',
  verifying: 'Entrando…',
  resend: 'Reenviar código',
  otherContact: { email: 'Usar outro e-mail', phone: 'Usar outro celular' },
} as const;
