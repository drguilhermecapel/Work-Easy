/** Texts of the "Quero trabalhar" door at the top of /para-profissionais (plan QT-01). */
export const porta = {
  pergunta: 'O que você quer fazer?',
  servicos: 'Prestar serviços',
  servicosDetalhe: 'Diarista, passadeira e outros serviços',
  dirigir: 'Dirigir',
  dirigirDetalhe: 'Levar passageiros de carro em São Paulo',
  /** Second line of "Dirigir" while the network takes no rides (DD235), and until the server answers. */
  dirigirFechado: 'Ainda não abriu',
  /** The way back in for who registered before and has no session on this phone. */
  jaTenho: 'Já tenho cadastro',
  /** What it costs, in sight and before the registration. The rule is the one of the terms (DD244); the folded page has it in full. */
  custoTitulo: 'Quanto custa',
  custo: [
    'O cadastro é grátis e não tem mensalidade.',
    'Os primeiros 20 serviços do site, somando todo mundo, são sem taxa.',
    'Depois, você paga 10% de cada serviço concluído que veio pelo site, também quando o cliente repete.',
    'Antes de cobrar, avisamos e pedimos o seu aceite por escrito. Algumas profissões não têm essa taxa.',
  ],
  fatosTitulo: 'Antes de começar',
  fatos: [
    'Separe o RG ou a CNH, o CPF e a certidão de antecedentes.',
    'A certidão é grátis e mostramos como tirar.',
    'A equipe confere o seu cadastro antes de você receber pedidos.',
  ],
  saibaMais: 'Saiba mais sobre ferramentas, taxa e cadastro',
  /** The registration as it is today, in the order it happens. */
  passos: [
    { titulo: 'Responda 4 perguntas', texto: 'O que você faz, onde você está, o seu nome e o seu celular. Depois você entra com o seu e-mail.' },
    { titulo: 'Envie as fotos dos seus documentos', texto: 'Uma de cada vez, com a câmera do celular. Só você e a equipe que analisa o cadastro veem os arquivos.' },
    { titulo: 'Espere a análise da equipe', texto: 'Volte ao seu cadastro para ver a resposta. Se um documento for recusado, você vê o motivo e envia outro.' },
    {
      titulo: 'Receba pedidos de São Paulo e região',
      texto:
        'Só depois da aprovação você aparece nas buscas e vê pedidos. Você escolhe quais responder, e a quantidade depende da procura. Se a equipe recusar um documento depois, você sai das buscas até a nova aprovação.',
    },
  ],
  documentosTitulo: 'Documentos que podem ser pedidos',
  documentosTexto: 'Depende do que você faz. A equipe pode pedir:',
  registroTitulo: 'Se a sua profissão tem registro',
  registroTexto: [
    'Na sua página, o número aparece como informado por você. Depois que a equipe confere o documento, ele aparece como confirmado.',
    'As regras de cada profissão ficam na página do serviço. Quando uma regra ainda está a confirmar, a página avisa.',
  ],
} as const;
