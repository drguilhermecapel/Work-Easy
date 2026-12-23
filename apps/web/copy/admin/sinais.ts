// Texts of the panel "Sinais da corrida" in the ride release console (plan FD-12).
export const sinais = {
  nomes: { location: 'Posição do motorista', push: 'Aviso no aparelho do motorista', guest_price: 'Preço da corrida antes de entrar', offer_details: 'Valor e destino na oferta ao motorista', public_share: 'Viagem compartilhada por link' } as Record<string, string>,
  propor: (nome: string) => `Propor ligar: ${nome}`,
  intro: 'A evidência é a resposta escrita do advogado sobre este item. Depois da validade, o sinal desliga sozinho em até 1 hora.',
  enviada: (nome: string) => `Proposta enviada: ${nome}.`,
  semDado: 'O banco ainda não informa os sinais.',
  ligadoAte: (data: string) => `Ligado até ${data}.`,
  ligadoSemData: 'Ligado, sem validade gravada.',
  desligado: 'Desligado.',
} as const;
