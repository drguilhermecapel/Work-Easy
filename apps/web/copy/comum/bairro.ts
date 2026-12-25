// Texts of "Onde?" (components/address/DistrictField.tsx), the same field in the request and in the registration of
// who works. Convention in docs/arquitetura/textos.md.

export const bairro = {
  exemplo: 'Ex.: Vila Madalena',
  toque: 'Toque no seu bairro',
  carregando: 'Carregando os bairros…',
  usado: 'Usado da última vez',
  escolhido: (nome: string) => `Bairro escolhido: ${nome}.`,
  naoAchamos: 'Não achamos esse bairro na cidade de São Paulo. Só atendemos nessa cidade. Escolha na lista o mais perto de você.',
  lista: 'Ver a lista de bairros',
  listaTitulo: 'Escolha o bairro mais perto de você',
} as const;
