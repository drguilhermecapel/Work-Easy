// Title and demo texts of the sign-in screen (pages/conta/Entrar.tsx); its questions are in entrarSimples.ts. Convention in
// docs/arquitetura/textos.md: one module per screen, stable keys, no sentence built by concatenation.

export const entrar = {
  title: 'Entrar',
  demoTitle: 'Login ainda não disponível',
  demoLines: [
    'Esta versão é uma demonstração: não há contas reais e nada do que você digita é armazenado.',
    'Para ver as telas de cliente, prestador e médico, use o seletor de papel no menu.',
  ],
} as const;
