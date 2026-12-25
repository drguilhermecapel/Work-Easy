// Words of Minha conta (DD237): the rows of the page, what opens in each one, and the links of components/conta/RoleAndMore.tsx.

/** The stores and /excluir-conta name "Privacidade e excluir conta" and "Excluir minha conta": change them together. */
export const conta = {
  titulo: 'Minha conta',
  dados: 'Meus dados',
  privacidade: 'Privacidade e excluir conta',
  aceites: 'O que eu aceitei',
  copia: 'Baixar meus dados',
  bloqueados: 'Pessoas que bloqueei',
  excluir: 'Excluir minha conta',
  ajuda: 'Ajuda',
  ajudaMensagem: 'Olá! Preciso de ajuda com a minha conta no WorkEasy.',
  semPerfil: 'Não deu para carregar seus dados.',
  tentar: 'Tentar de novo',
} as const;

export const sairDaConta = {
  botao: 'Sair da conta',
  titulo: 'Quer sair da conta?',
  texto: 'Para voltar, você vai pedir outro código.',
  sim: 'Sair',
  nao: 'Ficar',
} as const;

export const meusDados = {
  nome: 'Nome completo',
  telefone: 'Celular com DDD',
  telefoneExemplo: '(11) 98765-4321',
  cidade: 'Cidade',
  salvar: 'Salvar',
  salvando: 'Salvando…',
  salvo: 'Pronto, dados salvos.',
} as const;

/** One title per purpose, also in the full history; `sentido` is what the person let happen and what taking it back does. */
export const aceites = {
  carregando: 'Carregando…',
  vazio: 'Você ainda não aceitou nada.',
  aceito: (dia: string) => `Aceito em ${dia}`,
  retirado: (dia: string) => `Retirado em ${dia}`,
  ler: 'Ler o texto',
  retirar: 'Retirar',
  retirarQual: (titulo: string) => `Retirar: ${titulo}`,
  voltar: 'Autorizar de novo',
  voltarQual: (titulo: string) => `Autorizar de novo: ${titulo}`,
  historico: (total: number) => `Ver o histórico completo (${total})`,
  linha: (quando: string, titulo: string, aceitou: boolean, versao: string) =>
    `${quando}: ${titulo}, ${aceitou ? 'aceito' : 'recusado'} (versão ${versao})`,
  itens: {
    terms: { titulo: 'Termos de Uso' },
    privacy: { titulo: 'Política de Privacidade' },
    age_declaration: { titulo: 'Tenho 18 anos completos' },
    background_check: {
      titulo: 'Certidão de antecedentes',
      sentido:
        'Você deixou o WorkEasy usar a certidão que enviou para analisar o seu cadastro. Se você retirar, ela é apagada depois de 30 dias. Até lá, quem já podia ver a certidão continua podendo. Excluir a sua conta também apaga a certidão.',
      deNovo: 'Se você autorizar, o WorkEasy volta a usar a certidão que você enviar para analisar o seu cadastro.',
    },
    location: {
      titulo: 'Localização',
      sentido: 'Você deixou o WorkEasy guardar onde você está quando registra a entrada e a saída do plantão.',
      deNovo: 'Se você autorizar, o WorkEasy volta a guardar onde você está quando registra a entrada e a saída do plantão.',
    },
    ai_assist: {
      titulo: 'Ajuda com inteligência artificial',
      sentido:
        'Você deixou o WorkEasy enviar o que você escreve nessa ajuda a um serviço de inteligência artificial de outra empresa. Se você retirar, só essa ajuda para.',
      deNovo: 'Se você autorizar, o que você escreve nessa ajuda volta a ir para a inteligência artificial de outra empresa.',
    },
    marketing: {
      titulo: 'Novidades e ofertas',
      sentido: 'Você deixou o WorkEasy mandar novidades por WhatsApp ou e-mail. Os avisos dos seus pedidos não dependem disto.',
      deNovo: 'Se você autorizar, o WorkEasy volta a mandar novidades por WhatsApp ou e-mail.',
    },
  },
} as const;

export const copiaDosDados = {
  texto: 'Um arquivo com o que guardamos sobre você.',
  baixar: 'Baixar meus dados',
  baixando: 'Preparando o arquivo…',
  pronto: 'Pronto. O arquivo está nos seus downloads.',
  incompleto: 'Uma parte dos seus dados ficou fora do arquivo. Tente baixar de novo mais tarde.',
} as const;

export const bloqueios = {
  texto: 'Quem você bloqueia não aparece para você e não recebe seus pedidos. A pessoa não é avisada.',
  cliente: 'Cliente de um pedido',
  profissional: 'Profissional',
  desde: (dia: string) => `desde ${dia}`,
  desbloquear: 'Desbloquear',
  desbloquearQuem: (nome: string) => `Desbloquear ${nome}`,
} as const;

export const exclusao = {
  texto: [
    'Seu nome, telefone, e-mail e documentos são apagados. Não dá para desfazer.',
    'Pagamentos e atendimentos já feitos ficam guardados sem o seu nome, porque a lei fiscal obriga.',
  ],
  /** Only for whoever is in the care line: other people count on those shifts. */
  cuidado: 'Na linha de cuidado, os plantões marcados são cancelados. As suas casas e as pessoas cuidadas são apagadas.',
  tudo: 'Ver tudo o que acontece',
  confirmar: (palavra: string) => `Para confirmar, digite ${palavra}`,
  falta: (palavra: string) => `Digite ${palavra} para confirmar.`,
  excluindo: 'Excluindo…',
  prontoTitulo: 'Conta excluída',
  pronto: 'Seus dados pessoais foram apagados. Pagamentos e atendimentos já feitos ficam guardados sem o seu nome.',
  inicio: 'Voltar ao início',
} as const;

export const demonstracao = {
  titulo: 'Conta ainda não disponível',
  linhas: [
    'Esta versão é uma demonstração: não há contas reais e nenhum dado pessoal é guardado.',
    'Seus dados, a cópia deles e a exclusão da conta ficam aqui quando o app estiver funcionando.',
  ],
} as const;

/** What is not in the menu, each link only for whoever has access to it. */
export const mais = {
  preciso: 'Preciso de um serviço',
  pedidos: 'Meus pedidos',
  plantoes: 'Plantões de equipe',
  cuidado: 'Cuidado',
  admin: 'Administração',
} as const;
