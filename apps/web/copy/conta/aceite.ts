// Texts of the acceptance of the terms and of the age declaration (components/TermsGate.tsx) and of the sheet that
// shows them in full (components/conta/LegalSheet.tsx). The two sentences next to the boxes are what is recorded:
// they change only together with their versions in config/legal.ts.

export const aceite = {
  checking: 'Só um instante…',
  title: 'Antes de continuar',
  titleSignedIn: 'Você entrou. Falta só isto:',
  /** Signed in, and what was already accepted could not be read. */
  titleOffline: 'Você entrou',
  titleRenewed: 'Os termos mudaram',
  renewed: 'Leia a versão nova e aceite para continuar.',
  terms: 'Li e aceito os Termos de Uso e a Política de Privacidade.',
  age: 'Declaro que tenho 18 anos completos.',
  missing: 'Marque esta caixa para continuar.',
  readTerms: 'Ler os Termos de Uso',
  readPrivacy: 'Ler a Política de Privacidade',
  accept: 'Aceitar e continuar',
  accepting: 'Registrando…',
  termsTitle: 'Termos de Uso',
  privacyTitle: 'Política de Privacidade',
  loading: 'Carregando o texto…',
  semTexto: 'Não deu para carregar o texto. Confira a sua internet.',
} as const;
