// Names of the recruiting channels in the review queue (plan LO-07; O02, section 4).

export const origem = {
  rotulo: 'Origem',
  semOrigem: 'não registrada',
  canais: {
    indicacao: 'Indicação',
    portaria: 'Portaria ou síndico',
    comercio: 'Comércio do bairro',
    'grupo-bairro': 'Grupo do bairro',
    escola: 'Escola de formação',
    'cate-sebrae': 'CATe ou Sebrae',
    'perfil-publico': 'Perfil público',
  },
} as const;

export const channelName = (source: string | null): string =>
  source && source in origem.canais ? origem.canais[source as keyof typeof origem.canais] : origem.semOrigem;
