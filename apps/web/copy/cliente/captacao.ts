// What a person reads first on the public pages for who needs a service (/como-funciona and /para-familias). The long
// paragraphs written for search engines stay in data/static-pages.json, inside the rows that open.

export const perguntas = 'Perguntas frequentes';

export const comoFunciona = {
  resumo: 'Diga o que precisa e onde. Quem faz esse serviço pode responder com o preço, e você escolhe.',
  pedir: 'Fazer um pedido',
  passosTitulo: 'Passo a passo',
  passos: [
    { title: 'Diga o que precisa', text: 'Escreva do seu jeito e diga onde vai ser o serviço.' },
    { title: 'Receba respostas', text: 'Profissionais aprovados de São Paulo e região podem responder com o preço.' },
    { title: 'Escolha uma', text: 'Compare as respostas e toque na que preferir. Você marca o dia e a hora.' },
    { title: 'Acompanhe', text: 'O serviço combinado fica em "Meus serviços".' },
  ],
  paraQuem: 'Para quem vai o meu pedido?',
  quantas: 'Quantas respostas eu recebo?',
  limite: (n: number | null) => (n === null ? 'Cada pedido recebe um número limitado de respostas.' : `Cada pedido recebe até ${n} ${n === 1 ? 'resposta' : 'respostas'}.`),
  quantasTexto: 'O pedido fica aberto por um tempo limitado. Quem só respondeu não vê o seu telefone.',
  pagar: 'Como eu pago?',
  pagarTexto: [
    'Quando o pagamento pelo app está ligado, você paga por Pix, boleto ou cartão.',
    'Quando não está, você combina o valor e o pagamento direto com o profissional.',
  ],
  nota: 'Posso dar nota para o profissional?',
  notaTexto: [
    'Sim, depois de pagar pelo app ou de confirmar que o serviço foi feito.',
    'Em algumas profissões a nota não aparece para todos. Só você, o profissional e a equipe veem a sua.',
  ],
  regras: 'Cada serviço tem regras próprias?',
  regrasPagina: 'A página de cada serviço mostra:',
  naoFaz: 'O que o WorkEasy não faz?',
} as const;

export const familias = {
  oQueE: 'É a parte do WorkEasy para a família organizar cuidadores em casa.',
  /** While the line is closed to the person (D12): an ordinary request is what she can do today. */
  fechada: 'Ela ainda não abriu. Hoje você pode pedir um cuidador como qualquer outro serviço.',
  pedirCuidador: 'Pedir um cuidador de idosos',
  aberta: 'Você marca o dia, a hora e o valor do plantão e oferece a cuidadores aprovados.',
  pedirPlantao: 'Pedir pela linha de cuidado',
  emergencia: 'Em emergência, ligue 192 (SAMU).',
  emergenciaTexto: 'Não espere resposta do app.',
  linha: 'O que é a linha de cuidado?',
  plantao: 'Como funciona o plantão?',
  registro: 'Como fica registrado que o cuidador esteve lá?',
  limite: 'Quantos dias por semana o mesmo cuidador pode vir?',
  saude: 'A linha de cuidado é um serviço de saúde?',
} as const;
