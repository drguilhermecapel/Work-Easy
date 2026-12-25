// Texts of the simple interface kit (components/ui, plan FD-06) and of the "larger text" switch. Convention in
// docs/arquitetura/textos.md: one module per screen, stable keys, no sentence built by concatenation.

export const kit = {
  loading: 'Carregando…',
  close: 'Fechar',
  back: 'Voltar',
  next: 'Continuar',
  finish: 'Enviar',
  busy: 'Aguarde…',
  /** "Passo 2 de 4": the numbers go in by position, never by concatenating a sentence. */
  progress: (step: number, total: number) => `Passo ${step} de ${total}`,
  selectPlaceholder: 'Escolher',
  selectChosen: 'Escolhido',
  uiSize: 'Letras e botões maiores',
  theme: {
    label: 'Tela escura (em teste)',
    failed: 'Não foi possível ligar a tela escura agora. Tente de novo.',
  },
} as const;

export const vitrine = {
  title: 'Peças da interface simples',
  intro: 'Página só da prévia, para ver as peças e medir as jornadas. Não aparece no site publicado.',
  sheetOpen: 'Abrir folha inferior',
  sheetTitle: 'Folha inferior',
  sheetText: 'Escape ou o botão Fechar devolvem o foco para quem abriu.',
  stepsTitle: 'Uma pergunta por tela',
  whatLabel: 'O que você precisa?',
  whereLabel: 'Em qual bairro?',
  whenLabel: 'Quando?',
  whatOptions: [
    { value: 'diarista', label: 'Diarista' },
    { value: 'passadeira', label: 'Passadeira' },
  ],
  whereOptions: [
    { value: 'vila-mariana', label: 'Vila Mariana' },
    { value: 'saude', label: 'Saúde' },
    { value: 'moema', label: 'Moema' },
    { value: 'ipiranga', label: 'Ipiranga' },
    { value: 'jabaquara', label: 'Jabaquara' },
    { value: 'cursino', label: 'Cursino' },
  ],
  whenOptions: [
    { value: 'manha', label: 'Manhã' },
    { value: 'tarde', label: 'Tarde' },
    { value: 'qualquer', label: 'Tanto faz' },
  ],
  tabs: [
    { id: 'inicio', label: 'Início', text: 'Seu próximo passo aparece aqui.' },
    { id: 'pedidos', label: 'Pedidos', text: 'Pedidos novos para você.' },
    { id: 'ganhos', label: 'Ganhos', text: 'Quanto você recebeu nesta semana.' },
  ],
  emptyTitle: 'Nada por aqui ainda',
  emptyText: 'Quando chegar um pedido, ele aparece nesta lista.',
  emptyAction: 'Pedir um serviço',
  done: 'Pronto. Na tela de verdade, aqui o pedido seria enviado.',
  action: 'Ação principal',
} as const;
