// The words of "Mandar o meu preço" (plan QT-09). The rest of that form is in copy/trabalho/simples.ts.

export const proposta = {
  enviando: 'Enviando…',
  cancelar: 'Cancelar',
  preco: (moeda: string) => `Seu preço (${moeda})`,
  precoInvalido: 'Informe o preço em reais, por exemplo 180,00.',
  mensagem: 'Mensagem para o cliente (opcional)',
  irAPartirDe: (dia: string) => `Você pode ir a partir de ${dia}`,
} as const;
