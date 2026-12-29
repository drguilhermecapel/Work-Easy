import type { HelpReason } from '../../services/rideSupport';

/** Help of the team, asked for on the screen of the ride (O35). It promises no time to answer. */
export const ajuda = {
  botao: 'Preciso de ajuda',
  esconder: 'Fechar a ajuda',
  titulo: 'Ajuda da equipe',
  sobre: 'O que aconteceu?',
  motivos: {
    safety: 'Não me sinto seguro',
    no_show: 'O motorista não veio',
    schedule: 'O horário',
    price: 'O preço',
    payment: 'O pagamento',
    other: 'Outra coisa',
  } satisfies Record<HelpReason, string>,
  escolha: 'Toque em uma das opções.',
  pedir: 'Pedir ajuda',
  enviando: 'Enviando…',
  pedido: (protocolo: string) => `Pedido registrado. Número: ${protocolo}.`,
  ensaio: 'Corrida de teste: ninguém é chamado.',
  atendendo: 'A equipe está atendendo agora.',
  atendendoAte: (hora: string) => `A equipe atende até ${hora}.`,
  semPlantao: 'A equipe não está atendendo agora. O seu pedido fica registrado.',
  anteriores: 'Seus pedidos nesta corrida',
  resolvido: 'resolvido',
  aberto: 'em aberto',
} as const;

/** The panel of "Emergência" on the simple screen. The call comes before it, on the sheet. */
export const ocorrencia = {
  titulo: 'O que aconteceu?',
  escolha: 'Toque em uma das opções.',
  tipos: {
    accident: 'Acidente',
    emergency: 'Corro perigo',
    harassment: 'Assédio',
    discrimination: 'Discriminação',
    lost_item: 'Perdi um objeto',
    other: 'Outra coisa',
  },
  avisar: 'Avisar a equipe',
  avisado: (protocolo: string) => `Aviso registrado. Número: ${protocolo}.`,
  naoLiga: 'Este aviso não chama a polícia nem a ambulância. Para isso, ligue.',
  /** What the car was seen doing, when the system asks by itself whether everything is well. */
  checagem: {
    stale_signal: 'Paramos de receber a posição do carro.',
    long_stop: 'O carro está parado há um tempo.',
    route_deviation: 'O carro saiu do caminho previsto.',
    unexpected_end: 'A corrida terminou de um jeito que não esperávamos.',
  } as Record<string, string>,
  precisaAjuda: 'Você precisa de ajuda?',
  bem: 'Estou bem',
  precisa: 'Preciso de ajuda',
  respondido: 'Resposta registrada.',
  mais: 'Mais opções de segurança',
} as const;
