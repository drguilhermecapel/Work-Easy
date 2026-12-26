// Texts of "O que está ligado" (plan FD-12): what each switch, number, channel and validity does, in plain words.
// Every setting of the database has an entry here; test/admin/ligado.test.tsx fails when a new one has none.

export type GrupoChave = 'pessoas' | 'ia' | 'avisos' | 'dinheiro' | 'corridas' | 'menu' | 'regras' | 'semEfeito';

export interface TextoChave {
  titulo: string;
  grupo: GrupoChave;
  /** A switch: what is true in each position. */
  ligada?: string;
  desligada?: string;
  /** A number, a list or a text: what it does. */
  efeito?: string;
  /** Read before turning it on. */
  cuidado?: string;
  /** Turning it on asks for these words, because it depends on something outside the site. */
  frase?: string;
  /**
   * Where it changes: aqui = on this screen; configuracoes = the settings screen; leitura = only shown here.
   */
  onde: 'aqui' | 'configuracoes' | 'leitura';
}

const RESPOSTA_DO_ADVOGADO = 'tenho a resposta do advogado';
/** The kept payment (DD240) is the owner's own decision. The same words are in ENABLE_PHRASES (services/admin.ts). */
const ASSUMO_O_RISCO = 'assumo o risco sem advogado';

export const chaves: Record<string, TextoChave> = {
  ui_journeys: {
    titulo: 'Telas novas',
    grupo: 'pessoas',
    efeito: 'Escolhe quem vê as telas novas em cada caminho do site.',
    onde: 'aqui',
  },
  progressive_verification_enabled: {
    titulo: 'Documentos pedidos por etapa',
    grupo: 'pessoas',
    ligada: 'Para enviar o cadastro bastam documento e selfie. Os demais ficam para antes de aprovar.',
    desligada: 'Todos os documentos são pedidos antes do envio.',
    cuidado: 'Depende da resposta escrita do advogado sobre o cadastro fiscal (pergunta 15).',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  instant_booking_enabled: {
    titulo: 'Contratar na hora',
    grupo: 'pessoas',
    ligada: 'Quem pede vê até 3 opções com preço e horário e sai com o atendimento confirmado.',
    desligada: 'Todo pedido espera a resposta de quem trabalha.',
    cuidado: 'Depende da resposta escrita do advogado sobre a confirmação automática (pergunta A08).',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  provider_payout_enabled: {
    titulo: 'Receber no Pix',
    grupo: 'pessoas',
    ligada: 'Quem trabalha manda o saldo para a própria chave Pix, na tela Ganhos.',
    desligada: 'O saldo fica na conta de recebimento, e a tela não mostra o botão.',
    cuidado: 'Antes, faça um repasse de teste. O banco dos pagamentos precisa liberar o envio automático.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  escrow_enabled: {
    titulo: 'Pagamento retido até a confirmação',
    grupo: 'pessoas',
    ligada: 'O pagamento fica na conta do WorkEasy. Quando o cliente confirma o serviço, a parte de quem trabalhou sai sozinha por Pix. Sem reclamação em 7 dias, sai do mesmo jeito.',
    desligada: 'O pagamento novo segue direto para quem trabalha. O que já está retido continua esperando a confirmação.',
    cuidado: 'Antes, tenha por escrito que o banco dos pagamentos aceita este uso. Há regra do Banco Central e efeito no imposto. Nunca retire da conta o valor retido.',
    frase: ASSUMO_O_RISCO,
    onde: 'aqui',
  },
  call_now_enabled: {
    titulo: 'Chamar agora',
    grupo: 'pessoas',
    ligada: 'Quem tem urgência chama até 10 pessoas ao mesmo tempo. A primeira que aceita fica com o serviço.',
    desligada: 'O pedido urgente espera propostas, como os outros.',
    cuidado: 'Só funciona com “Contratar na hora” ligada. Espera a pergunta A08 e gente livre no bairro.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  provider_review_sla_days: {
    titulo: 'Prazo para analisar um cadastro',
    grupo: 'pessoas',
    efeito: 'Dias úteis usados para mostrar a data prevista de resposta. Vale para cadastros enviados depois da mudança.',
    onde: 'aqui',
  },
  featured_occupations: {
    titulo: 'Atalhos da página inicial',
    grupo: 'pessoas',
    efeito: 'Serviços mostrados como atalho. Lista vazia mostra os serviços do lançamento.',
    onde: 'leitura',
  },
  pilot_neighborhoods: {
    titulo: 'Bairros atendidos',
    grupo: 'pessoas',
    efeito: 'Só estes bairros recebem pedidos, e só dos serviços do lançamento. Os outros serviços ficam em breve, com lista de espera. Lista vazia abre todos os bairros e serviços.',
    onde: 'configuracoes',
  },
  journey_tracking_enabled: {
    titulo: 'Medição dos passos',
    grupo: 'pessoas',
    ligada: 'O site conta onde as pessoas param, sem saber quem são.',
    desligada: 'Nenhum passo é contado.',
    cuidado: 'Confira antes se o texto de privacidade publicado já fala desta medição.',
    onde: 'aqui',
  },
  search_miss_log_enabled: {
    titulo: 'Buscas sem resultado',
    grupo: 'pessoas',
    ligada: 'O painel mostra as palavras que a busca não entendeu, sem saber quem buscou.',
    desligada: 'Nenhuma palavra é guardada.',
    cuidado: 'Só ligue depois da revisão de privacidade. Confira se o texto publicado já fala desta contagem.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  min_client_build: {
    titulo: 'Versão mínima do aplicativo',
    grupo: 'semEfeito',
    efeito: 'Nenhuma tela usa este número ainda.',
    onde: 'leitura',
  },
  request_assist_enabled: {
    titulo: 'IA para escrever o pedido',
    grupo: 'ia',
    ligada: 'As contas escolhidas abaixo recebem ajuda da IA para dizer o que precisam.',
    desligada: 'Ninguém usa a IA no pedido.',
    cuidado: 'Peça antes ao advogado a revisão do texto de concordância com a IA.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  request_assist_open: {
    titulo: 'IA no pedido para todas as contas',
    grupo: 'ia',
    ligada: 'Toda pessoa com conta pode receber a sugestão da IA no pedido, até o gasto máximo do dia.',
    desligada: 'No pedido, vale a parte das contas escolhida abaixo.',
    cuidado: 'Só tem efeito com “IA para escrever o pedido” ligada. O texto de concordância precisa da revisão do advogado.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  quote_assist_enabled: {
    titulo: 'IA para escrever o orçamento',
    grupo: 'ia',
    ligada: 'As contas escolhidas abaixo recebem ajuda da IA para escrever o orçamento.',
    desligada: 'Ninguém usa a IA no orçamento.',
    cuidado: 'Peça antes ao advogado a revisão do texto de concordância com a IA.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  ai_pilot_percent: {
    titulo: 'Quantas contas usam a IA',
    grupo: 'ia',
    efeito: 'Parte das contas que pode usar a IA, escolhida por sorteio fixo. O grupo de teste usa sempre.',
    onde: 'aqui',
  },
  ai_pilot_daily_usd_micros: {
    titulo: 'Gasto máximo com IA por dia',
    grupo: 'ia',
    efeito: 'Ao chegar neste valor, a IA para até o gasto das últimas 24 horas cair. Com zero, ela fica parada.',
    onde: 'aqui',
  },
  request_media_study_enabled: {
    titulo: 'Pesquisa sobre voz e foto',
    grupo: 'ia',
    ligada: 'O grupo de teste da IA responde se prefere texto, voz ou foto.',
    desligada: 'A pergunta não aparece para ninguém.',
    onde: 'aqui',
  },

  notify_failover_enabled: {
    titulo: 'Avisos com ordem de canais',
    grupo: 'avisos',
    ligada: 'Se um canal falha, o aviso segue sozinho para o próximo. Inclui os avisos do cadastro.',
    desligada: 'Cada aviso usa um só canal. Sem esse canal, a pessoa não é avisada.',
    onde: 'aqui',
  },
  device_push_enabled: {
    titulo: 'Avisos no celular ou computador',
    grupo: 'avisos',
    ligada: 'As pessoas podem permitir avisos no próprio aparelho.',
    desligada: 'O site não oferece avisos no aparelho.',
    cuidado: 'Teste primeiro no seu aparelho. O parágrafo de privacidade também precisa da resposta do advogado.',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },
  web_push_public_key: {
    titulo: 'Assinatura dos avisos no navegador',
    grupo: 'avisos',
    efeito: 'Criada na publicação do site. Sem ela, o navegador não recebe avisos.',
    onde: 'leitura',
  },
  live_updates_enabled: {
    titulo: 'Telas que se atualizam sozinhas',
    grupo: 'avisos',
    ligada: 'A tela de espera muda em segundos quando algo acontece.',
    desligada: 'A tela de espera confere as novidades de tempos em tempos.',
    cuidado: 'Confira antes o limite de conexões ao vivo do plano do banco de dados.',
    onde: 'aqui',
  },
  notification_daily_cap: {
    titulo: 'Avisos por pessoa em um dia',
    grupo: 'avisos',
    efeito: 'Passando deste número, os avisos do dia param para aquela pessoa.',
    onde: 'leitura',
  },
  ops_validity_alerts_enabled: {
    titulo: 'E-mail de validade perto do fim',
    grupo: 'avisos',
    ligada: 'Você recebe um e-mail 30 dias antes e outro 7 dias antes.',
    desligada: 'Nenhum e-mail é enviado. As datas continuam nesta tela.',
    onde: 'aqui',
  },

  commission_enabled: {
    titulo: 'Comissão da plataforma',
    grupo: 'dinheiro',
    ligada: 'O site pode cobrar 10% de cada serviço, com o aceite de quem trabalha.',
    desligada: 'Novos atendimentos ficam sem comissão.',
    onde: 'configuracoes',
  },
  service_recurring_commission_enabled: {
    titulo: 'Comissão nos serviços que se repetem',
    grupo: 'dinheiro',
    ligada: 'Os 10% valem para novos aceites, inclusive de quem já se conhece.',
    desligada: 'Nenhum novo aceite tem comissão.',
    onde: 'configuracoes',
  },

  ride_address: {
    titulo: 'Endereço na tela de corrida',
    grupo: 'corridas',
    efeito: 'Três ajudas para achar o endereço. Cada uma liga separada.',
    cuidado: 'Em produção, cada ajuda depende da resposta escrita do advogado (decisão 18 do plano).',
    frase: RESPOSTA_DO_ADVOGADO,
    onde: 'aqui',
  },

  driver_waitlist_enabled: {
    titulo: 'Lista de espera de motoristas',
    grupo: 'corridas',
    ligada: 'Com as corridas fechadas, quem quer dirigir deixa cidade e se tem carro.',
    desligada: 'Quem quer dirigir só lê que as corridas não abriram.',
    cuidado: 'A tela promete aviso na abertura e guarda as respostas por até 12 meses. Ligue só se for cumprir.',
    onde: 'aqui',
  },

  surface_staffing: {
    titulo: 'Plantões de equipe no menu',
    grupo: 'menu',
    ligada: 'O menu mostra os plantões de equipe.',
    desligada: 'Os plantões saem do menu. Quem tem o link continua entrando.',
    onde: 'aqui',
  },
  surface_rides: {
    titulo: 'Mobilidade no site',
    grupo: 'menu',
    ligada: 'O site fala das corridas e diz se já abriram.',
    desligada: 'O site não fala de corridas. Os links antigos abrem a página inicial.',
    onde: 'aqui',
  },
  surface_ride_extras: {
    titulo: 'Extras de corrida no menu',
    grupo: 'semEfeito',
    ligada: 'As telas novas não têm esse menu.',
    desligada: 'As telas novas não têm esse menu. Quem tem o link continua entrando.',
    onde: 'leitura',
  },
  surface_ensaio: {
    titulo: 'Demonstração de corrida no menu',
    grupo: 'semEfeito',
    ligada: 'As telas novas não têm esse menu.',
    desligada: 'As telas novas não têm esse menu.',
    onde: 'leitura',
  },
  surface_prototypes: {
    titulo: 'Protótipos no menu',
    grupo: 'semEfeito',
    ligada: 'As telas novas não têm esse menu.',
    desligada: 'As telas novas não têm esse menu.',
    onde: 'leitura',
  },
  care_line_open: {
    titulo: 'Linha Cuidado no menu',
    grupo: 'menu',
    ligada: 'Todos veem a linha Cuidado.',
    desligada: 'Só quem já participa vê a linha Cuidado.',
    onde: 'configuracoes',
  },

  proposal_limit: {
    titulo: 'Propostas por pedido',
    grupo: 'regras',
    efeito: 'Chegando neste número, o pedido não recebe outras propostas.',
    onde: 'configuracoes',
  },
  labor_lock_days_per_week: {
    titulo: 'Dias por semana na mesma casa',
    grupo: 'regras',
    efeito: 'Limite de dias da mesma profissional para a mesma família. Protege da regra de emprego doméstico.',
    onde: 'configuracoes',
  },
  pro_grace_days: {
    titulo: 'Tolerância do plano pago antigo',
    grupo: 'regras',
    efeito: 'Dias extras para assinaturas antigas. O plano pago não é mais vendido.',
    onde: 'leitura',
  },

  commission_bps: {
    titulo: 'Percentual antigo de comissão',
    grupo: 'semEfeito',
    efeito: 'Nenhuma regra usa este número. A comissão de serviço é fixa em 10%.',
    onde: 'leitura',
  },
  commission_cap_cents: {
    titulo: 'Teto antigo da comissão',
    grupo: 'semEfeito',
    efeito: 'Nenhuma regra usa este número. A comissão de serviço não tem teto.',
    onde: 'leitura',
  },
  free_proposals_per_month: {
    titulo: 'Propostas grátis por mês',
    grupo: 'semEfeito',
    efeito: 'Era do plano pago antigo. Hoje as propostas não têm esse limite.',
    onde: 'leitura',
  },
  pro_price_cents: {
    titulo: 'Preço do plano pago antigo',
    grupo: 'semEfeito',
    efeito: 'O plano pago não é mais vendido.',
    onde: 'leitura',
  },
  pro_trial_days: {
    titulo: 'Teste grátis do plano pago antigo',
    grupo: 'semEfeito',
    efeito: 'O plano pago não é mais vendido.',
    onde: 'leitura',
  },
};

export const ligado = {
  titulo: 'O que está ligado',
  intro: 'Tudo que muda o comportamento do site, em um lugar só. Cada mudança fica registrada com nome e data.',
  carregando: 'Consultando o que está ligado…',
  tentarDeNovo: 'Tentar de novo',
  estado: { ligada: 'Ligada', desligada: 'Desligada', semEfeito: 'Sem efeito hoje' },
  grupos: {
    pessoas: 'O que as pessoas veem',
    ia: 'Assistente com IA',
    avisos: 'Avisos e atualização',
    dinheiro: 'Dinheiro',
    corridas: 'Corridas',
    menu: 'O que aparece no menu',
    regras: 'Limites',
    semEfeito: 'Sem efeito hoje',
  } satisfies Record<GrupoChave, string>,
  semEfeitoIntro: 'Sobraram de versões antigas. Mudar um destes valores não muda nada no site.',
  outras: 'Outras chaves',
  outrasIntro: 'Estão gravadas no banco e ainda não têm explicação nesta tela.',
  mudouPor: (nome: string, data: string) => `Última mudança: ${nome}, em ${data}`,
  mudouSemNome: (data: string) => `Última mudança em ${data}`,
  nuncaMudou: 'Ninguém mudou por aqui ainda.',
  valor: 'Valor atual',
  vazio: 'Vazio',
  todosBairros: 'Todos os bairros',
  gerada: 'Criada',
  naoGerada: 'Ainda não criada',
  dias: (n: number) => (n === 1 ? '1 dia útil' : `${n} dias úteis`),
  mudarEmConfiguracoes: 'Mudar em Configurações',
  ligar: (titulo: string) => `Ligar: ${titulo}`,
  desligar: (titulo: string) => `Desligar: ${titulo}`,
  mudar: (titulo: string) => `Mudar: ${titulo}`,
  mudarDePara: (de: string, para: string) => `De “${de}” para “${para}”. A mudança vale em até 5 minutos.`,
  confirmarLigar: 'Ligar',
  confirmarDesligar: 'Desligar',
  confirmar: 'Confirmar mudança',
  caminhos: { cliente: 'Quem precisa de um serviço', trabalho: 'Quem quer trabalhar', corrida: 'Quem pede corrida', motorista: 'Quem dirige' },
  modos: { off: 'Ninguém', opt_in: 'Só quem tem o link de teste', on: 'Todos' },
  ajudasEndereco: {
    autosearch: 'Buscar o endereço ao digitar',
    reverse: 'Mostrar o nome da rua da posição',
    guest: 'Buscar endereço sem conta',
  },
  validades: {
    titulo: 'Datas de validade',
    intro: 'Depois da data, o item para de funcionar sozinho.',
    nenhuma: 'Nada em vigor tem data para acabar.',
    linha: (data: string) => `Vale até ${data}`,
  },
  canais: {
    titulo: 'Canais e serviços ligados ao site',
    intro: 'O site informa só se a credencial existe. O valor dela nunca aparece aqui.',
    sim: 'Configurado',
    nao: 'Não configurado',
    semNoticia: 'Sem informação ainda',
    conferido: (data: string) => `Conferido em ${data}`,
    nomes: {
      email: 'E-mail',
      whatsapp: 'WhatsApp',
      web_push: 'Aviso no navegador',
      android_push: 'Aviso no aplicativo Android',
      ios_push: 'Aviso no aplicativo iPhone',
      payments: 'Cobrança por Pix e cartão',
      payments_webhook: 'Confirmação automática de pagamento',
      ai: 'Inteligência artificial',
      route: 'Cálculo de rota das corridas',
      address: 'Busca de endereço',
    },
  },
  corridas: {
    titulo: 'Liberações das corridas',
    intro: 'Ligar pede duas pessoas: uma propõe e outra aprova. Desligar vale na hora.',
    real: 'Este site está no modo real de corridas.',
    teste: 'Este site está no modo de demonstração de corridas.',
    ativos: (n: number) => (n === 0 ? 'Nada ligado' : n === 1 ? '1 em vigor' : `${n} em vigor`),
    semConta: 'Veja na liberação',
    esperando: (n: number) => (n === 1 ? '1 proposta esperando' : `${n} propostas esperando`),
    sinais: { location: 'Posição do motorista durante a viagem', push: 'Aviso de corrida no aparelho do motorista', guest_price: 'Preço da corrida antes de entrar na conta', offer_details: 'Valor e destino na oferta ao motorista', public_share: 'Viagem compartilhada por link, sem conta' },
    abrir: 'Abrir a liberação das corridas',
  },
  legais: {
    titulo: 'Textos legais',
    vigentes: 'Em vigor',
    rascunho: 'Rascunho, esperando o advogado',
    versao: (versao: string) => `Versão ${versao}`,
  },
  contas: (n: number) => (n === 0 ? 'Nenhuma' : n === 100 ? 'Todas' : `${n} em cada 100`),
  porDia: (valor: string) => `${valor} por dia`,
  gastoIa: (gasto: string, teto: string, usos: number) => `Últimas 24 horas: ${gasto} de ${teto}, em ${usos === 1 ? '1 uso' : `${usos} usos`}.`,
  ia: (n: number) => (n === 0 ? 'Nenhuma conta no grupo de teste da IA.' : n === 1 ? '1 conta no grupo de teste da IA.' : `${n} contas no grupo de teste da IA.`),
} as const;
