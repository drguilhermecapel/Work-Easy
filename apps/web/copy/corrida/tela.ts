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
    'Ao abrir outro aplicativo de corrida, cada opção diz quais dados vão pelo link.',
    'A WorkEasy registra qual opção de corrida você escolheu.',
  ],
  creditos: 'Créditos do mapa',
  creditoOsm: '© Colaboradores do OpenStreetMap',
  creditoGeoapify: 'Powered by Geoapify',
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
