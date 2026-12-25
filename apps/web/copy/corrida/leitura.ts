// What the screens of the passenger and of the driver say when the server does not answer. In a module of its own, so
// that the screens of one do not load all the texts of the other.

export const leitura = {
  falhou: 'Não deu para carregar. Confira sua internet.',
  tentar: 'Tentar de novo',
} as const;
