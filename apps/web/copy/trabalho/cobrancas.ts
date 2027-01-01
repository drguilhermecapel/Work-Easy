import { clientes } from './clientes';
import { ganhos } from './ganhos';

// "Cobranças" (/pro/cobrancas on the simple screens): charging a client of the professional. The app sends nothing to
// the client by itself, so the texts always end in who has to send it. Convention in docs/arquitetura/textos.md.

const { cpfErrado } = clientes;
const { esperando, pago, recebido, devolvido } = ganhos.situacao;

export const cobrancas = {
  semConta: 'Para cobrar, primeiro diga onde você quer receber.',
  fechada: 'Ainda não dá para cobrar por aqui',
  cadastrar: 'Cadastrar',
  nada: 'Nada para cobrar agora',
  nadaTexto: 'Marque um atendimento com um cliente seu, ou espere ele aceitar um orçamento.',
  verClientes: 'Ver os meus clientes',

  nova: 'Cobrar um cliente',
  oQue: 'O que você quer cobrar?',
  vaiCobrar: (valor: string, nome?: string) => (nome ? `Você vai cobrar ${valor} de ${nome}.` : `Você vai cobrar ${valor}.`),
  quemPaga: 'Quem vai pagar?',
  clienteNovo: (nome: string) => `${nome} (cliente novo)`,
  cpf: 'CPF do cliente',
  cpfDica: 'Sem ele não dá para cobrar por aqui. Se for empresa, escreva o CNPJ.',
  trocarCpf: 'Trocar o CPF do cliente (opcional)',
  trocarCpfDica: 'O CPF dele já está salvo.',
  semCpf: 'Este cliente tem conta no WorkEasy e o CPF dele não está aqui. Por enquanto não dá para cobrar dele por aqui.',
  semNome: 'Este orçamento está sem o nome do cliente. Primeiro coloque o cliente na sua lista.',
  // Under each field of the form: without an answer, or with a number that is neither a CPF nor a CNPJ
  problemas: {
    target: 'Escolha o que você quer cobrar.',
    payer: 'Escolha quem vai pagar.',
    document: 'Escreva o CPF do cliente.',
    wrongDocument: cpfErrado,
  },
  fazer: 'Fazer a cobrança',
  fazendo: 'Fazendo…',
  tarifa: 'O WorkEasy não cobra nada por isso. A tarifa do pagamento é descontada do valor.',

  forma: 'Como o cliente vai pagar',
  formas: { pix: 'Pix', boleto: 'Boleto', credit_card: 'Cartão', undefined: 'O cliente escolhe' },
  ate: 'Até que dia ele pode pagar (opcional)',
  ateDica: 'Sem essa data, ele pode pagar até amanhã.',

  pronta: (valor: string) => `A cobrança de ${valor} está pronta.`,
  jaExistia: 'Essa cobrança já estava feita.',
  /** The person came to charge one thing (a quote, a job), and it was paid in the meantime. */
  jaPago: 'Esse serviço já foi pago.',
  mande: 'Agora mande para o cliente. Ele só recebe se você mandar.',
  whatsapp: 'Enviar pelo WhatsApp',
  leitura: 'Se o cliente está com você, ele pode ler este código com o celular.',
  codigoQr: 'Código QR do Pix para o cliente pagar',
  outrosJeitos: 'Outros jeitos de mandar',
  copiaCola: 'Pix copia e cola',
  copiar: 'Copiar o código Pix',
  pagina: 'Abrir a página de pagamento',
  cartao: 'O cliente escreve o cartão na página de pagamento. O WorkEasy não vê nem guarda o cartão.',
  outra: 'Fazer outra cobrança',

  suas: 'Suas cobranças',
  // The same words as in "Ganhos"; what nobody paid is only told here
  situacao: {
    pending: esperando,
    confirmed: pago,
    held: pago,
    received: recebido,
    released: recebido,
    refunded: devolvido,
    failed: 'O pagamento não deu certo',
    canceled: 'Cobrança cancelada',
  },
  podePagarAte: (dia: string) => `Pode pagar até ${dia}.`,
  prazoPassou: (dia: string) => `O prazo para pagar passou em ${dia}.`,
  feitaEm: (dia: string) => `Feita em ${dia}.`,
  mandarDeNovo: 'Mandar de novo',
  baixar: 'Baixar a lista de cobranças',
  nota: 'Fazer a nota fiscal no site do governo',
  notaDica: 'O WorkEasy não faz a nota fiscal.',
} as const;
