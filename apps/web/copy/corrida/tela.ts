/** Texts of the single ride screen (plan CP-01). Common words only: corrida, preço, embarque, motorista. */
export const tela = {
  titulo: 'Sua corrida',
  carregando: 'Carregando corridas…',
  semRedeTitulo: 'Ainda não temos corridas',
  semRedeTexto: 'O WorkEasy ainda não tem motoristas. Por enquanto, não dá para pedir corrida aqui.',
  voltarInicio: 'Voltar ao início',
  maisOpcoes: 'Mais opções',
  queroDirigir: 'Quero dirigir',
  queroDirigirDetalhe: 'Levar passageiros de carro pelo WorkEasy',
  privacidade: 'Endereços e mapa usam serviços de outras empresas.',
  saibaMais: 'Saiba mais',
  privacidadeItens: [
    'Ao abrir, o mapa do WorkEasy ou do OpenFreeMap recebe seu IP e a região vista.',
    'A busca de endereços fora da lista local é feita pela Geoapify, só com conta.',
    'Para mostrar o preço, o WorkEasy recebe os dois pontos. Um serviço de rotas calcula o caminho entre eles.',
    'Se você já permitiu a localização, o embarque começa na sua posição.',
    'O WorkEasy registra qual opção de corrida você escolheu.',
  ],
  creditos: 'Créditos do mapa',
  creditoOsm: '© Colaboradores do OpenStreetMap',
  creditoGeoapify: 'Powered by Geoapify',
  /** A piece of the screen that did not load, with its name. */
  parteFalhou: (parte: string) => `"${parte}" não abriu. Confira a internet.`,
  abrirDeNovo: 'Tentar abrir de novo',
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
  /** Only the next screen asks for the ride: two buttons that say "pedir" looked like two rides (O35). */
  continuar: 'Continuar',
  entrar: 'Entrar para pedir',
  confirmaDepois: 'Você confere o embarque e pede na próxima tela.',
  entreParaVer: 'Entre na sua conta para ver o preço desta corrida.',
  semCaminho: 'Não achamos um caminho de carro entre os dois pontos. Confira os endereços.',
  limite: 'Você já viu muitos preços hoje. Tente de novo amanhã.',
  falhou: 'Não deu para calcular o preço agora.',
  tentarDeNovo: 'Tentar de novo',
  semMotoristasAqui: 'Ainda não temos motoristas do WorkEasy para este trajeto.',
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

/** A price that went up and was left without an answer (O35). */
export const novoPreco = {
  titulo: 'Quer esta corrida?',
  explica: 'Este preço espera sua resposta. Nada foi pedido ainda.',
  recusado: 'Você recusou este preço.',
  outra: 'Pedir outra corrida',
  de: 'Embarque:',
  opcao: 'Tipo:',
  preco: 'Preço:',
  vale: (hora: string) => `Este preço vale até ${hora}.`,
  naoQuero: 'Não quero',
} as const;

/** What the page itself says around the steps of a ride already asked for; each step keeps its own texts in its file. */
export const viagem = {
  procurando: 'Procurando motorista',
  buscaCancelada: 'Pedido cancelado. Você não paga nada.',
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
    'O WorkEasy usa os dois endereços para calcular o preço e achar um motorista.',
    'O motorista que aceitar recebe o embarque e o destino.',
    'O preço é fechado e o pagamento é por Pix.',
  ],
} as const;

/** Plan CP-03: nobody sends this notice yet, so no screen offers it. Who asked for it before can still leave. */
export const aviseMe = {
  cancelar: 'Não quero mais ser avisado',
  cancelado: 'Pronto. Você não vai mais receber este aviso.',
} as const;
