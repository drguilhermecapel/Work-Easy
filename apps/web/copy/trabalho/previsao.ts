// Expected answer date of a registration in review (plan QT-05). A forecast, never a promise: the server writes it.

export const previsao = {
  ate: (dia: string) => `Previsão de resposta: até ${dia}.`,
  passou: 'A análise está demorando mais do que o previsto. Desculpe a demora.',
} as const;
