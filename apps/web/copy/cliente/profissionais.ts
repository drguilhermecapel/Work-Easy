// Texts of the list of who offers a service (components/cliente/ProvidersSection.tsx, DD252): where to look, who is
// there and the way out when there is nobody. Convention in docs/arquitetura/textos.md.

const pessoas = (total: number): string => (total === 1 ? '1 profissional' : `${total} profissionais`);

export const profissionais = {
  titulo: 'Quem faz este serviço',

  onde: 'Onde procurar?',
  tantoFaz: 'Tanto faz',
  umBairro: 'Só em um bairro',
  perto: 'Perto de um bairro',
  bairro: 'Qual bairro ou cidade?',
  escolhaBairro: 'Escolha o bairro. Até lá, a lista mostra todos.',
  distancia: 'Até que distância?',
  km: (km: number) => `${km} km`,

  achamos: (total: number, temMais: boolean) => (temMais ? `Mostrando ${pessoas(total)}.` : `${pessoas(total)} na lista.`),
  ninguemBairro: (bairro: string) => `Ainda não há profissionais em ${bairro}.`,
  ninguemPerto: (bairro: string, km: number) => `Ainda não há profissionais a até ${km} km de ${bairro}.`,
  poucos: 'Há poucos profissionais aqui. Você pode procurar em mais lugares.',
  verTodos: 'Ver profissionais em qualquer bairro (Tanto faz)',
  ampliar: (km: number) => `Ampliar raio de busca para ${km} km`,

  principal: (ocupacao: string) => `Profissão principal: ${ocupacao}`,
  tambem: 'Também faz',
  maisServicos: (total: number) => (total === 1 ? '+1 serviço' : `+${total} serviços`),
  distanciaDe: (lugar: string, km: number) => (km < 1 ? lugar : `${lugar}, a cerca de ${Math.round(km)} km`),

  nota: (media: string, total: number) => `${media} (${total} ${total === 1 ? 'avaliação' : 'avaliações'})`,
  agendar: 'Agendar',
  verPagina: 'Ver página',
  verMais: 'Ver mais profissionais',
} as const;
