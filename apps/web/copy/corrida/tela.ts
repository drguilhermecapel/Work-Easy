/** Texts of the single ride screen (plan CP-01). Common words only: corrida, preço, embarque, motorista. */
export const tela = {
  titulo: 'Sua corrida',
  carregando: 'Carregando corridas…',
  tentarDeNovo: 'Tentar de novo',
  semRedeTitulo: 'Ainda não temos motoristas aqui',
  semRedeTexto: 'Por enquanto, a WorkEasy não faz corridas na sua região.',
  semRedeDepois: 'Quando houver motoristas perto de você, esta tela vai mostrar o preço antes de pedir.',
  voltarInicio: 'Voltar ao início',
  maisOpcoes: 'Mais opções',
  queroDirigir: 'Quero dirigir',
  queroDirigirDetalhe: 'Levar passageiros de carro pela WorkEasy',
  privacidade: 'Endereços e mapa usam serviços de outras empresas.',
  saibaMais: 'Saiba mais',
  privacidadeItens: [
    'Ao abrir, o mapa do WorkEasy ou do OpenFreeMap recebe seu IP e a região vista.',
    'A busca de endereços fora da lista local é feita pela Geoapify, só com conta.',
    'Para mostrar o preço, a WorkEasy recebe os dois pontos. Um serviço de rotas calcula o caminho entre eles.',
    'Se você já permitiu a localização, o embarque começa na sua posição.',
    'A WorkEasy registra qual opção de corrida você escolheu.',
  ],
  creditos: 'Créditos do mapa',
  creditoOsm: '© Colaboradores do OpenStreetMap',
  creditoGeoapify: 'Powered by Geoapify',
} as const;

/** Choosing where to go (DD235): one question at a time, the destination first. */
export const trajeto = {
  paraOnde: 'Para onde?',
  deOnde: 'De onde você sai?',
  confira: 'Confira os pontos',
  regiao: 'Planejamento de corrida',
  inverter: 'Inverter embarque e destino',
  verMapa: 'Abrir mapa',
  fecharMapa: 'Fechar mapa',
  mesmoPonto: 'O embarque e o destino são o mesmo ponto. Troque um deles.',
} as const;

/** Plan CP-04: the price before asking for the ride, for whoever has an account and, behind its switch, for a visitor. */
export const preco = {
  entrarParaVer: 'Entrar para ver o preço',
  calculando: 'Calculando o preço…',
  fechado: 'preço fechado',
  chegaEm: 'Chega em',
  viagem: 'Viagem',
  minutos: (n: number) => `${n} min`,
  pedir: (tipo: string) => `Pedir ${tipo}`,
  entrar: 'Entrar para pedir',
  confirmaDepois: 'Ainda não é o pedido. Você confirma o embarque na próxima tela.',
  entreParaVer: 'Entre na sua conta para ver o preço desta corrida.',
  semCaminho: 'Não achamos um caminho de carro entre os dois pontos. Confira os endereços.',
  limite: 'Você já viu muitos preços hoje. Tente de novo amanhã.',
  falhou: 'Não deu para calcular o preço agora.',
  tentarDeNovo: 'Tentar de novo',
  semMotoristasAqui: 'Ainda não temos motoristas da WorkEasy para este trajeto.',
  ninguemLivre: 'Nenhum motorista livre perto do embarque agora.',
  minhasCorridas: 'Suas viagens',
  voltarAoPreco: 'Voltar ao preço',
} as const;

/** Plan CP-05: confirm where the driver comes and ask for the ride. */
export const embarque = {
  titulo: 'Confirme o embarque',
  motoristaVem: 'O motorista vai até:',
  destino: 'Destino:',
  ajustar: 'Ajustar o ponto no mapa',
  pagamento: 'Pagamento',
  pix: 'Pix',
  confirmar: 'Confirmar embarque e pedir',
  concordar: 'Concordar e pedir',
  pedirPor: (valor: string) => `Pedir por ${valor}`,
  pedindo: 'Pedindo…',
  precoMudou: (antes: string, agora: string) => `O preço mudou de ${antes} para ${agora}. Nada foi pedido ainda.`,
  semResposta: 'A resposta não chegou. Toque de novo: isso não cria outra corrida.',
  jaTemCorrida: 'Você já tem uma corrida em andamento.',
  verCorrida: 'Ver minha corrida',
  pixAberto: 'Falta pagar o Pix da última corrida. Depois você pode pedir outra.',
  verPix: 'Pagar agora',
  fechado: 'Os pedidos de corrida estão fechados agora. Tente mais tarde.',
  venceu: 'O pedido não foi feito. Veja o preço de novo.',
  verPreco: 'Ver o preço de novo',
  leiaAviso: 'Leia o aviso e toque em "Concordar e pedir".',
  pedido: 'Corrida pedida',
  procurando: 'Procurando um motorista para você.',
  acompanhar: 'Acompanhar a corrida',
  voltar: 'Voltar',
} as const;

/** What the page itself says around the steps of a ride already asked for; each step keeps its own texts in its file. */
export const viagem = {
  procurando: 'Procurando motorista',
  buscaCancelada: 'Pedido cancelado. Você não paga nada.',
  voltar: 'Voltar ao motorista',
  voltarViagem: 'Voltar à viagem',
  voltarPagamento: 'Voltar ao pagamento',
  pagamento: 'Abrindo o pagamento…',
  voltarResumo: 'Voltar ao resumo',
  resumo: 'Abrindo o resumo da viagem…',
  carregando: 'Abrindo sua corrida…',
  cancelada: 'A corrida foi cancelada. Você pode pedir outra agora.',
} as const;

/**
 * Notice of the first ride, accepted with the tap on "Concordar e pedir". A new text takes a new version
 * here and in the database (private.ride_notice_version), which records it in the consent history. Waits for the lawyer's review.
 */
export const avisoCorrida = {
  versao: '2026-12',
  titulo: 'Antes da sua primeira corrida',
  itens: [
    'A WorkEasy usa os dois endereços para calcular o preço e achar um motorista.',
    'O motorista que aceitar recebe o embarque e o destino.',
    'O preço é fechado e o pagamento é por Pix.',
  ],
} as const;

/** Plan CP-03: "Avise-me quando chegar". The point is rounded to about 1 km. */
export const aviseMe = {
  titulo: 'Avise-me quando chegar',
  texto: 'Mandamos um aviso quando houver motoristas da WorkEasy perto de você.',
  acao: 'Avise-me quando chegar',
  entrar: 'Entrar para ser avisado',
  posicao: 'Para saber a região, pedimos sua posição uma vez. Guardamos só a região, com cerca de 1 km de precisão.',
  buscando: 'Pegando a região…',
  pronto: 'Pronto. Vamos avisar quando houver motoristas na sua região.',
  jaEstava: 'Você já pediu aviso para esta região.',
  semPosicao: 'Sem a sua posição não dá para saber a região. Permita a localização e tente de novo.',
  cancelar: 'Não quero mais ser avisado',
  cancelado: 'Pronto. Você não vai mais receber este aviso.',
  limite: 'Você já pediu aviso para 5 regiões. Cancele os avisos para pedir outra.',
} as const;
