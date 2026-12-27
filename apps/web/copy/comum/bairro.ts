// Texts of "Onde?" (components/address/DistrictField.tsx), the same field in the request and in the registration of
// who works. Convention in docs/arquitetura/textos.md.

export const bairro = {
  exemplo: 'Ex.: Vila Madalena ou Guarulhos',
  toque: 'Toque no lugar certo',
  carregando: 'Carregando a lista…',
  usado: 'Usado da última vez',
  escolhido: (nome: string) => `Lugar escolhido: ${nome}.`,
  naoAchamos: 'Não achamos. Escreva o bairro, se for na cidade de São Paulo, ou o nome da cidade da região. Ou escolha na lista.',
  lista: 'Ver a lista de bairros e cidades',
  listaTitulo: 'Escolha o bairro ou a cidade',
} as const;
