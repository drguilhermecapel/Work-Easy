// Plan SC-02: 20 phrases written the way a person without technical words types in São Paulo, frozen for the
// lexical search (catalog/lexicalSearch.ts). At least 18 must bring one of the expected services in the top 3.
// Synthetic: no person, no address, no provider. Keep the labels fixed when comparing rules; add a phrase, never
// change one to make it pass.

export interface FraseLeiga {
  text: string;
  /** Any of these slugs in the top 3 counts as a hit. */
  expected: readonly string[];
}

export const FRASES_LEIGAS: readonly FraseLeiga[] = [
  { text: 'o chuveiro queimou', expected: ['instalacao-de-chuveiro-eletrico'] },
  { text: 'privada entupida', expected: ['desentupidor', 'encanador'] },
  { text: 'acabou a luz só aqui em casa', expected: ['eletricista-residencial-e-comercial'] },
  { text: 'alguém pra passar roupa', expected: ['passadeira'] },
  { text: 'faxineira pra sexta feira', expected: ['diarista'] },
  { text: 'montar guarda roupa', expected: ['montador-de-moveis'] },
  { text: 'pintar o apartamento todo', expected: ['pintor'] },
  { text: 'cortar cabelo em casa', expected: ['cabeleireiro', 'beleza-a-domicilio-salao-movel', 'barbeiro'] },
  { text: 'manicuri em casa', expected: ['manicure-e-pedicure'] },
  { text: 'dar banho no cachorro', expected: ['banho-e-tosa'] },
  { text: 'alguém pra cuidar da minha mãe idosa', expected: ['cuidador-de-idosos'] },
  { text: 'babá pra noite', expected: ['baba'] },
  { text: 'reforço de matemática pro meu filho', expected: ['aulas-de-matematica', 'reforco-escolar'] },
  { text: 'meu carro não liga', expected: ['auto-eletrica', 'troca-de-bateria-automotiva-a-domicilio', 'mecanico-automotivo', 'socorro-mecanico-24-horas'] },
  { text: 'pneu furado', expected: ['borracheiro'] },
  { text: 'geladeira não tá gelando', expected: ['conserto-de-geladeira-e-freezer'] },
  { text: 'tomada dando choque', expected: ['instalacao-de-tomadas-e-interruptores', 'eletricista-residencial-e-comercial'] },
  { text: 'infiltração no teto do quarto', expected: ['impermeabilizador', 'caca-vazamento', 'telhadista'] },
  { text: 'perdi a chave de casa', expected: ['chaveiro'] },
  { text: 'muita barata na cozinha', expected: ['dedetizador'] },
];
