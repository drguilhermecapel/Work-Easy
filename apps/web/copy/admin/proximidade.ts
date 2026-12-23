// Texts of the panel "Despacho por posição" in the ride release console (plan DM-03).
export const proximidade = {
  titulo: 'Despacho por posição',
  praca: (codigo: string) => `Praça ${codigo}`,
  propor: 'Propor ligar o despacho por posição',
  semPosicao: 'Para propor, ligue antes "Posição do motorista" em "Sinais da corrida".',
  intro: 'Depois da validade, a praça volta sozinha ao despacho por área.',
  enviada: 'Proposta enviada: despacho por posição.',
  semDado: 'O banco ainda não informa as praças.',
  ligadoAte: (data: string) => `Ligado até ${data}.`,
  ligadoSemData: 'Ligado, sem validade gravada.',
  desligado: 'Desligado: a corrida é oferecida por área.',
  regra: (segundos: number, motoristas: number, metros: number) =>
    `Uma oferta por vez, de ${segundos} segundos, para até ${motoristas} motoristas em até ${metros} metros.`,
  oque: 'despacho por posição',
  campos: { offer_seconds: 'Tempo da oferta (segundos)', max_candidates: 'Motoristas por busca', radius_m: 'Raio (metros)' },
} as const;

/** The panel "Carro no mapa desde o aceite" (plan DM-06), same shape as the one above. */
export const carroNoMapa = {
  ...proximidade,
  titulo: 'Carro no mapa desde o aceite',
  propor: 'Propor mostrar o carro desde o aceite',
  intro: 'Só ligue com a resposta escrita do advogado. Depois da validade, o carro volta a aparecer só após o embarque.',
  enviada: 'Proposta enviada: carro no mapa desde o aceite.',
  desligado: 'Desligado: o passageiro vê o carro só depois do embarque.',
  regra: 'O passageiro vê o carro do motorista que aceitou, até o fim da viagem. Mais ninguém vê.',
  oque: 'carro no mapa desde o aceite',
} as const;
