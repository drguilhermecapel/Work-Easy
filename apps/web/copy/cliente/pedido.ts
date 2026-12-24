// Texts of the guided request (pages/cliente/PedidoGuiado.tsx, plan SC-05): what, where, when, then confirm.
// Convention in docs/arquitetura/textos.md.

export const pedido = {
  titulo: 'Pedir um serviço',
  oQue: 'O que você precisa?',
  oQueAjuda: 'Escreva do seu jeito. Ex.: minha pia está vazando',
  oQueLegenda: 'Escolha o serviço',
  entendi: (nome: string) => `Entendi: você precisa de ${nome}.`,
  trocar: 'Trocar o serviço',
  semResultado: 'Não achamos esse serviço. Tente outras palavras.',
  onde: 'Onde vai ser o serviço?',
  ondeAjuda: 'Digite o nome do bairro',
  ondeLegenda: 'Bairros',
  ultimo: 'Último usado',
  carregandoBairros: 'Carregando bairros…',
  semBairro: 'Nenhum bairro com esse nome. Confira a escrita.',
  quando: 'Quando você precisa?',
  quandoLegenda: 'Dia',
  dias: { asap: 'O quanto antes', today: 'Hoje', tomorrow: 'Amanhã', day: 'Escolher dia' },
  diaEscolhido: 'Qual dia?',
  periodoLegenda: 'Período',
  periodos: { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite', qualquer: 'Tanto faz' },
  confirmar: 'Confira o seu pedido',
  resumo: { servico: 'Serviço', bairro: 'Bairro', quando: 'Quando' },
  mais: 'Quer contar mais? (opcional)',
  maisAjuda: 'Não coloque telefone, endereço completo nem dados de saúde.',
  nome: 'Seu nome (opcional)',
  privacidade: 'Quem responde vê o pedido sem o seu telefone e o seu e-mail.',
  enviar: 'Enviar pedido',
  entrarEnviar: 'Entrar e enviar',
  entrarAviso: 'Você entra na sua conta e volta para esta tela. O pedido fica guardado.',
  carregandoConta: 'Carregando sua conta…',
  /** Words of "when" kept in preferred_dates, which the provider's screens show. */
  quandoTexto: {
    now: 'Agora',
    asap: 'O quanto antes',
    today: (dia: string) => `Hoje (${dia})`,
    tomorrow: (dia: string) => `Amanhã (${dia})`,
    day: (dia: string) => `Dia ${dia}`,
    periodo: { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite', qualquer: 'em qualquer horário' },
  },
  /** Description when the person typed nothing long enough. */
  descricaoAuto: (servico: string, bairro: string, quando: string) => `${servico} em ${bairro}. ${quando}.`,
} as const;

/** The second opinion on the service, when the words did not settle it (plan SC-13). */
export const palpite = {
  procurando: 'Procurando o serviço certo…',
  pergunta: (nome: string) => `Entendi: você precisa de ${nome}. É isso?`,
  sim: 'Sim, é isso',
  nao: 'Não, escolher na lista',
} as const;
