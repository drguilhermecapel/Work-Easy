// Apart from tela.ts, so that these texts load only with the steps that show them.

/** Plan CP-11: the end of the trip on one screen. */
export const fim = {
  regiao: 'Fim da viagem',
  titulo: 'Como foi a viagem?',
  carregando: 'Abrindo o resumo da viagem…',
  confirmado: 'Pagamento confirmado. Obrigado por viajar com o WorkEasy.',
  toque: 'Toque em uma estrela. A nota não muda depois.',
  estrelas: (n: number) => (n === 1 ? '1 estrela' : `${n} estrelas`),
  obrigado: 'Obrigado pela sua nota.',
  recibo: 'Resumo da viagem',
  valor: 'Valor',
  data: 'Data',
  de: 'De',
  para: 'Para',
  motorista: 'Motorista',
  pagamento: 'Pagamento',
  pago: 'Pago',
  parteDevolvida: 'Pago, com uma parte devolvida',
  devolvido: 'Devolvido',
  conferencia: 'Em conferência',
  faltaPagar: 'Falta pagar',
  outraPessoa: 'Outra pessoa paga esta corrida',
  verPagamento: 'Ver o pagamento',
  detalhes: 'Ver detalhes',
  esconder: 'Esconder detalhes',
  outra: 'Pedir outra corrida',
  voltarLista: 'Voltar às viagens',
  denovo: 'Tentar de novo',
} as const;

/** The whole document behind "Ver detalhes". The full page of the rides keeps its own words, by leg. */
export const documento = {
  recibo: 'Recibo da corrida',
  valores: 'Valores da corrida',
  semCaminho: 'Os detalhes do caminho não estão disponíveis.',
  total: 'Valor final da corrida',
  outraPessoa: 'Outra pessoa paga esta corrida. Os valores e o recibo do pagamento ficam com ela.',
  conferencia: 'Valores em conferência.',
} as const;

export const gorjeta = {
  titulo: (nome: string) => (nome ? `Quer dar uma gorjeta para ${nome}?` : 'Quer dar uma gorjeta?'),
  opcional: 'É opcional. Você paga com outro Pix.',
  dar: (valor: string) => `Gorjeta de ${valor}`,
  preparando: 'Preparando o Pix da gorjeta…',
  valor: 'Pix da gorjeta:',
  mostrar: (valor: string) => `Mostrar o Pix da gorjeta de ${valor}`,
  semCodigo: 'O código do Pix não apareceu. Tente de novo.',
  esperando: 'Esperando o pagamento. Se mudar de ideia, é só não pagar.',
  recebida: (valor: string) => `Gorjeta de ${valor} recebida. Obrigado.`,
  conferencia: 'Nossa equipe precisa conferir a gorjeta. Não pague de novo.',
} as const;

export const historico = {
  titulo: 'Suas viagens',
  vazio: 'Você ainda não fez nenhuma viagem.',
  maisViagens: 'Ver mais viagens',
  outras: 'Ver marcadas e canceladas',
  marcadas: 'Corridas marcadas',
  semMarcadas: 'Nenhuma corrida marcada.',
  canceladas: 'Corridas canceladas',
  semCanceladas: 'Nenhuma corrida cancelada.',
  mudarMarcadas: 'Mudar ou cancelar uma marcada',
  voltarViagens: 'Voltar às viagens',
  voltar: 'Voltar',
} as const;
