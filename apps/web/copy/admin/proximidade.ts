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
