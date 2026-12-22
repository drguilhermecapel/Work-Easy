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
    'Ao abrir o mapa, o OpenFreeMap recebe seu IP e a região que aparece na tela.',
    'A busca de endereços fora da lista local é feita pela Geoapify, só com conta.',
    'Para mostrar o preço, a WorkEasy recebe os dois pontos. Um serviço de rotas calcula o caminho entre eles.',
    'Se você já permitiu a localização, o embarque começa na sua posição.',
    'Ao abrir outro aplicativo de corrida, cada opção diz quais dados vão pelo link.',
    'A WorkEasy registra qual opção de corrida você escolheu.',
  ],
  creditos: 'Créditos do mapa',
  creditoOsm: '© Colaboradores do OpenStreetMap',
  creditoGeoapify: 'Powered by Geoapify',
} as const;

/** Plan CP-04: the price before asking for the ride, for whoever has an account and, behind its switch, for a visitor. */
export const preco = {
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
  minhasCorridas: 'Minhas corridas',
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
  fechado: 'Os pedidos de corrida estão fechados agora. Tente mais tarde.',
  venceu: 'O pedido não foi feito. Veja o preço de novo.',
  verPreco: 'Ver o preço de novo',
  leiaAviso: 'Leia o aviso e toque em "Concordar e pedir".',
  pedido: 'Corrida pedida',
  procurando: 'Procurando um motorista para você.',
  acompanhar: 'Acompanhar a corrida',
  voltar: 'Voltar',
} as const;

/** Plan CP-06: looking for a driver. */
export const busca = {
  regiao: 'Busca de motorista',
  titulo: 'Procurando motorista',
  ha: 'Procurando há',
  avisa: 'Esta tela muda sozinha quando um motorista aceitar.',
  demora: 'Está demorando mais que o normal. Você pode esperar mais um pouco ou escolher outra saída.',
  ninguem: 'Nenhum motorista aceitou',
  encerrada: 'A busca terminou e o pedido foi cancelado. Você não paga nada.',
  embarque: 'Embarque:',
  destino: 'Destino:',
  verMapa: 'Ver o embarque no mapa',
  mapa: 'Ponto de embarque',
  abrindoMapa: 'Carregando mapa…',
  cancelar: 'Cancelar pedido',
  certeza: 'Cancelar o pedido?',
  semCusto: 'Enquanto ninguém aceitou, cancelar não custa nada.',
  simCancelar: 'Sim, cancelar',
  cancelando: 'Cancelando…',
  continuar: 'Continuar procurando',
  cancelado: 'Pedido cancelado. Você não paga nada.',
  deNovo: 'Tentar de novo',
  pedindo: 'Pedindo de novo…',
  outroApp: 'Abrir em outro app',
  trocar: 'Mudar os endereços',
  falhou: 'Não deu certo agora. Confira sua internet e toque de novo.',
  semResposta: 'A resposta não chegou. Toque de novo: isso não cria outra corrida.',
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
