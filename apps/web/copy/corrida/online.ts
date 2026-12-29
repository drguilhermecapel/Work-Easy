// Plan DM-02: "Ficar online" on the driver's phone. Apart from tela.ts: only the driver's screen loads these texts.
// The consent below is the version of private.ride_location_consent_version(): a new text takes a new version there.

export const online = {
  titulo: 'Receber corridas',
  ficar: 'Ficar online',
  entrando: 'Procurando sua posição…',
  sair: 'Ficar offline',
  ligado: 'Você está online',
  ate: (hora: string) => `Você recebe corridas até ${hora}.`,
  bloqueada: 'Pode bloquear a tela ou usar outro aplicativo.',
  comAviso: 'Este celular avisa quando chegar uma corrida.',
  semAviso: 'Deixe o aplicativo aberto para ver as corridas. O aviso com a tela bloqueada ainda não está ligado.',
  reconectando: 'Sem internet agora. Estamos tentando de novo.',
  noSite: 'Para ficar online, use o aplicativo do WorkEasy no celular.',
  noSiteMotivo: 'Ele acompanha sua posição mesmo com a tela bloqueada. O site não consegue.',

  autorizacao: 'Sua localização enquanto você estiver online',
  autorizacaoTexto: [
    'O WorkEasy coleta sua localização para chamar você para corridas perto.',
    'Isso continua com a tela bloqueada ou com outro aplicativo aberto.',
    'Durante uma corrida, o passageiro pode ver o carro no mapa.',
    'Ao ficar offline, a coleta para e apagamos sua última posição.',
    'As posições de uma corrida são apagadas depois de 24 horas.',
  ],
  concordo: 'Concordo e quero ficar online',
  agoraNao: 'Agora não',
  retirar: 'Retirar a autorização de localização',

  notificacao: {
    titulo: 'WorkEasy: você está online',
    texto: 'Sua localização está em uso para receber corridas. Abra o aplicativo para parar.',
  },

  // Names of the two kinds of notice in the settings of the phone
  canais: { ofertas: 'Corridas novas', avisos: 'Avisos da sua corrida' },

  avisos: {
    gps: 'Sinal de GPS fraco. Vá para um lugar aberto para receber corridas.',
    fora: 'Você saiu da área atendida. Volte para receber corridas.',
    relogio: 'A hora do celular parece errada. Ligue a data e a hora automáticas.',
  },
  problemas: {
    permissao: 'Permita a localização deste aplicativo nas configurações do celular.',
    notificacao: 'Permita as notificações. Elas mostram quando sua localização está em uso.',
    gps: 'Não achamos sua posição. Ligue o GPS e vá para um lugar aberto.',
    area: 'O WorkEasy ainda não atende corridas neste lugar.',
    cadastro: 'Seu cadastro de motorista não está liberado. Confira os documentos.',
    desligado: 'As corridas não estão abertas agora.',
    rede: 'Sem conexão. Confira a internet e toque de novo.',
    sessao: 'Seu acesso terminou. Entre de novo para ficar online.',
    turno: 'Seu horário terminou. Para continuar, toque em Ficar online.',
    caiu: 'Você ficou offline. Para voltar, toque em Ficar online.',
    saidaSemRede: 'Paramos de usar sua localização. Sem internet, você sai das corridas em até 3 minutos.',
  },
} as const;
