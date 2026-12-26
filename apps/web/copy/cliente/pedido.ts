// Texts of the guided request (pages/cliente/PedidoGuiado.tsx, plan SC-05): what, where, when, then confirm.
// Convention in docs/arquitetura/textos.md.

export const pedido = {
  titulo: 'Pedir um serviço',

  oQue: 'O que você precisa?',
  oQueAjuda: 'Ex.: preciso de uma faxina',
  opcoes: 'Toque no serviço certo',
  nenhumServe: 'Nenhum destes? Ver todos os serviços',
  procurando: 'Procurando…',
  escolhido: (nome: string) => `Serviço escolhido: ${nome}.`,

  onde: 'Onde vai ser o serviço?',
  /** The owner opened only some districts, and this is not one of them (components/cliente/PilotWaitlist.tsx). */
  foraDaLista: (bairro: string) => `Ainda não atendemos em ${bairro}.`,
  foraDaListaAjuda: 'Estamos começando por outros bairros. Ainda não há data para este.',
  anotarBairro: 'Anotar meu interesse neste bairro',
  anotando: 'Anotando…',
  entrarAnotar: 'Entrar para anotar meu interesse',
  anotado: (bairro: string) => `Anotado: você quer o serviço em ${bairro}.`,

  /** The service is not open yet, in any district (config/launchCell.ts). */
  emBreve: (servico: string) => `${servico}: em breve.`,
  emBreveBairro: 'Diga o seu bairro para entrar na lista de espera.',
  emBreveAjuda: 'Começamos por outros serviços. Ainda não há data para este.',
  anotarServico: 'Entrar na lista de espera',
  entrarEspera: 'Entrar na conta para a lista de espera',
  anotadoServico: (servico: string, bairro: string) => `Anotado: ${servico} em ${bairro}.`,

  quando: 'Quando você precisa?',
  quantoAntes: 'O quanto antes',
  hoje: (semana: string) => `Hoje, ${semana.toLowerCase()}`,
  amanha: (semana: string) => `Amanhã, ${semana.toLowerCase()}`,
  diaDaSemana: (semana: string, dia: number) => `${semana}, ${dia}`,
  outroDia: 'Outro dia',
  semana: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'],
  diaEscolhido: 'Qual dia?',
  periodoLegenda: 'Em que horário?',
  periodos: { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite', qualquer: 'Tanto faz' },

  /** Said under the question when "Continuar" comes before the answer: the next thing to do, by what is on the screen. */
  falta: {
    escreverServico: 'Escreva o que você precisa.',
    outrasPalavras: 'Escreva com outras palavras o que você precisa.',
    semBusca: 'A busca não abriu. Toque em "Tentar de novo".',
    tocarServico: 'Toque na opção certa para continuar.',
    escreverBairro: 'Escreva o nome do seu bairro.',
    tocarBairro: 'Toque no nome do seu bairro.',
    listaDeBairros: 'Escolha na lista o bairro mais perto de você.',
    esperarBairros: 'Espere a lista de bairros abrir.',
    semBairros: 'A lista de bairros não abriu. Tente de novo.',
    tocarDia: 'Toque no dia.',
    calendario: 'Escolha no calendário um dia de hoje em diante.',
  },

  confirmar: 'Confira o seu pedido',
  mudar: 'Mudar',
  resumo: {
    servico: { nome: 'Serviço', mudar: (valor: string) => `Mudar o serviço: ${valor}`, falta: 'Falta dizer o serviço' },
    bairro: { nome: 'Bairro', mudar: (valor: string) => `Mudar o bairro: ${valor}`, falta: 'Falta dizer o bairro' },
    quando: { nome: 'Quando', mudar: (valor: string) => `Mudar o dia: ${valor}`, falta: 'Falta dizer o dia' },
  },
  /** Nobody attends this service there yet. The request stays open for 7 days (requests.expires_at). */
  ninguem: (bairro: string) => `Ainda não temos ninguém para este serviço em ${bairro}.`,
  ninguemAjuda: 'Você pode deixar o pedido guardado por 7 dias. Ele aparece para quem começar a atender aí.',
  contou: 'O que você contou',
  mais: 'Quer contar mais? (opcional)',
  perguntaOpcional: (pergunta: string) => `${pergunta} (opcional)`,
  maisAjuda: 'Não coloque telefone, endereço completo nem dados de saúde.',
  nome: 'Seu nome (opcional)',
  privacidade: 'Quem vê o pedido não vê o seu telefone nem o seu e-mail.',
  enviar: 'Enviar pedido',
  enviado: 'Pedido enviado. Abrindo…',
  entrarEnviar: 'Entrar e enviar',
  entrarAviso: 'Para enviar, você entra ou cria a sua conta. Depois volta para esta tela, com tudo preenchido.',
  /** Back from the sign-in: the request was not sent yet, and this says what is left. */
  voltou: 'Você entrou. Agora é só enviar o pedido.',
  aceitou: 'Pronto. Agora é só enviar o pedido.',
  carregandoConta: 'Carregando sua conta…',

  /** Words of "when" kept in preferred_dates, which the provider's screens show. */
  quandoTexto: {
    now: 'Agora',
    asap: 'O quanto antes',
    hoje: 'Hoje',
    amanha: 'Amanhã',
    dia: (nome: string, data: string, periodo: string) => `${nome}, ${data}, ${periodo}`,
    periodo: { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite', qualquer: 'em qualquer horário' },
  },
  /** Description when the person wrote nothing long enough. The day has its own field. */
  descricaoAuto: (servico: string, bairro: string) => `${servico} em ${bairro}.`,
  descricaoAutoCurta: (servico: string, bairro: string) => `Pedido de ${servico} em ${bairro}.`,
} as const;

/** The second opinion on the service, when the words did not settle it (plan SC-13). */
export const palpite = {
  procurando: 'Procurando o serviço certo…',
  pergunta: (nome: string) => `Entendi: você precisa de ${nome}. É isso?`,
  sim: 'Sim, é isso',
  nao: 'Não, escolher na lista',
} as const;
