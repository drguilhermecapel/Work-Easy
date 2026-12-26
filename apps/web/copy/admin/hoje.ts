// Texts of the "Hoje" screen and of the grouped admin menu (plan LO-05).

export const hoje = {
  titulo: 'Hoje',
  intro: 'O que pede a sua ação agora. Toque numa linha para resolver.',
  carregando: 'Carregando o que há para hoje…',
  tudoEmDia: 'Nada pendente agora. Volte mais tarde.',
  pendencias: 'Pendências',
  contadores: {
    providers_to_review: { rotulo: 'Cadastros para analisar', para: '/admin/prestadores' },
    occupations_to_approve: { rotulo: 'Aprovados com ocupação para conferir', para: '/admin/prestadores' },
    requests_without_proposal: { rotulo: 'Pedidos sem proposta há mais de 2 h', para: '#pedidos-parados' },
    payments_to_review: { rotulo: 'Pagamentos para revisar', para: '/admin/pagamentos' },
    open_disputes: { rotulo: 'Disputas abertas', para: '/admin/disputas' },
    open_reports: { rotulo: 'Denúncias abertas', para: '/admin/denuncias' },
    waitlist: { rotulo: 'Pessoas na lista de espera', para: '/admin/painel' },
    ride_proposals: { rotulo: 'Liberações esperando a segunda pessoa', para: '/admin/corridas/liberacao' },
  },
  maisPedida: (bairro: string, n: number) => `Mais pedida: ${bairro} (${n})`,
  retido: (valor: string) => `${valor} da conta de pagamentos do WorkEasy são de clientes e profissionais, até a confirmação do serviço. Não retire esse valor.`,
  retidoVer: 'Ver os pagamentos',
  retidoLinhas: {
    to_refund: (n: number) => (n === 1 ? '1 serviço cancelado espera a devolução ao cliente.' : `${n} serviços cancelados esperam a devolução ao cliente.`),
    stuck: (n: number) => (n === 1 ? '1 valor confirmado pelo cliente não foi enviado há mais de 1 dia.' : `${n} valores confirmados pelos clientes não foram enviados há mais de 1 dia.`),
    late: (n: number) => (n === 1 ? '1 valor retido está parado: já passaram mais de 8 dias do serviço e ele não terminou.' : `${n} valores retidos estão parados: já passaram mais de 8 dias dos serviços e eles não terminaram.`),
  },
  pedidosTitulo: 'Pedidos parados',
  pedidosIntro: 'Abertos há mais de 2 horas sem nenhuma proposta. Procure quem atende ou fale com o cliente.',
  semPedidos: 'Nenhum pedido parado.',
  urgente: 'Urgente',
  idade: (horas: number) => horas < 48 ? `Aberto há ${horas} h` : `Aberto há ${Math.floor(horas / 24)} dias`,
  verPainel: 'Ver números completos (Painel)',
  corridasDesligadas: 'As corridas estão desligadas por enquanto.',
  tentarDeNovo: 'Tentar de novo',
} as const;

export const menuAdmin = {
  ligado: 'O que está ligado',
  nome: 'Administração',
  hoje: 'Hoje',
  grupos: {
    servicos: 'Serviços',
    corridas: 'Corridas',
    sistema: 'Sistema',
  },
} as const;

/** Dates that end soon, at the top of Hoje and Painel and in "O que está ligado" (plan FD-12). */
export const validade = {
  faltam: (n: number) => (n === 0 ? 'Acaba hoje' : n === 1 ? 'Falta 1 dia' : `Faltam ${n} dias`),
  acabou: (n: number) => (n === 1 ? 'Acabou ontem' : `Acabou há ${n} dias`),
  aviso: 'Validade perto do fim',
  ver: 'Ver as datas de validade',
} as const;
