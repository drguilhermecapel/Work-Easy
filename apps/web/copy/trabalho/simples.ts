// Simple mode of the proposal, the quote and the agenda (plan QT-10). Convention in docs/arquitetura/textos.md.

export const simples = {
  maisOpcoes: 'Mais opções',

  proposta: {
    quando: 'Quando você pode ir?',
    hoje: 'Hoje',
    amanha: 'Amanhã',
    outro: 'Outro dia',
    qualDia: 'Qual dia?',
    faltaQuando: 'Diga quando você pode ir.',
    faltaDia: 'Escolha o dia em que você pode ir.',
    cheio: (limite: number) => `Este pedido já recebeu ${limite} propostas, o máximo. Se alguém desistir, você pode mandar a sua.`,
  },

  orcamento: {
    cliente: 'Nome do cliente',
    oQue: 'O que é o serviço',
    oQueExemplo: 'Ex.: Pintura da sala',
    quanto: (moeda: string) => `Quanto custa (${moeda})`,
    faltaOQue: 'Diga o que é o serviço.',
    faltaQuanto: 'Diga quanto custa. Por exemplo: 180,00.',
    separar: 'Separar em vários itens',
    enviar: 'Enviar pelo WhatsApp',
    enviando: 'Preparando…',
    salvar: 'Salvar sem enviar',
    voltar: 'Voltar à lista',
    pronto: 'Orçamento pronto. Se o WhatsApp não abriu, toque no botão abaixo.',
    abrir: 'Abrir o WhatsApp',
    salvo: 'Orçamento salvo. O cliente ainda não recebeu.',
    outras: 'Copiar o link, imprimir ou desfazer',
  },

  agenda: {
    proximos: 'Próximos atendimentos',
    nenhum: 'Nenhum atendimento marcado',
    nenhumTexto: 'Responda aos pedidos para marcar o primeiro.',
    verPedidos: 'Ver pedidos',
    aceitar: 'Aceitar',
    concluir: 'Concluir',
    outrasOpcoes: 'Outras opções',
    maisDica: 'Marcar com um cliente seu, folgas, anteriores e plantões.',
  },

  horarios: {
    titulo: 'Seus horários',
    nenhum: 'Diga quando você atende. Os clientes só marcam nesses horários.',
    uteis: 'Dias úteis, 8h às 18h',
    todos: 'Todos os dias, 8h às 18h',
    escolher: 'Escolher',
    mudar: 'Mudar horários',
    salvando: 'Salvando…',
    salvo: 'Pronto. Seus horários foram salvos.',
    trocarTitulo: 'Trocar os seus horários?',
    trocarTexto: (novo: string) => `Os horários de hoje saem e fica só: ${novo}. O que já está marcado não muda.`,
    trocarSim: 'Sim, trocar',
    voltar: 'Voltar',
  },
} as const;
