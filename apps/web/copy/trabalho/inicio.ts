import type { DocumentPart } from '../../services/verificationPlan';

// Home of who works: one card with the next step (plan QT-07). Convention in docs/arquitetura/textos.md.

export const inicio = {
  titulo: 'Início',
  proximo: 'Seu próximo passo',
  atendimentos: (n: number) => (n === 1 ? 'Próximo atendimento' : 'Próximos atendimentos'),
  verAgenda: 'Ver a agenda',
  pedidos: 'Pedidos',
  esperam: (n: number) => (n === 1 ? '1 pedido espera o seu preço' : `${n} pedidos esperam o seu preço`),
  verPedidos: 'Ver pedidos',
  verPagina: 'Ver minha página',
  motivo: (texto: string) => `O que a equipe pediu: ${texto}`,
  ajudaMensagem: 'Olá! Preciso de ajuda com o meu cadastro no WorkEasy.',

  passos: {
    comecar: { titulo: 'Crie o seu cadastro', texto: 'São poucas perguntas e, depois, as fotos dos seus documentos.', botao: 'Começar' },
    suspenso: {
      titulo: 'O seu cadastro está suspenso',
      texto: 'Você não recebe pedidos por enquanto. Fale com a equipe para saber o motivo e o que fazer.',
      botao: 'Falar com uma pessoa',
    },
    registro: {
      titulo: 'O número do seu registro foi recusado',
      texto: (ocupacao: string) => `É o registro de ${ocupacao}. Escreva o número certo e envie de novo.`,
      botao: 'Corrigir o número',
    },
    refazer: { titulo: (item: string) => `Envie de novo: ${item}`, texto: 'A equipe não conseguiu aceitar o que você enviou.', botao: 'Enviar de novo' },
    autorizacao: {
      titulo: 'Autorize o uso da certidão',
      texto: 'Você retirou a autorização. Para trabalhar nesta profissão, autorize e envie outra.',
      botao: 'Autorizar e enviar',
    },
    foto: {
      documento: { titulo: 'Tire uma foto do seu documento', texto: 'Pode ser RG ou CNH.', botao: 'Tirar a foto' },
      selfie: { titulo: 'Tire uma selfie', texto: 'A equipe compara com a foto do documento.', botao: 'Tirar a selfie' },
    } satisfies Record<DocumentPart, { titulo: string; texto: string; botao: string }>,
    enviar: { titulo: (item: string) => `Envie: ${item}`, texto: 'A equipe precisa conferir antes de liberar os pedidos.', botao: 'Enviar' },
    enviarOutra: (ocupacoes: string) => `Assim você também pode receber pedidos de ${ocupacoes}.`,
    enviarCadastro: { titulo: 'Envie o seu cadastro', texto: 'Já temos tudo para a análise.', botao: 'Conferir e enviar' },
    responder: {
      titulo: (n: number) => (n === 1 ? 'Um cliente espera a sua resposta' : `${n} clientes esperam a sua resposta`),
      texto: 'Aceite ou recuse o horário pedido.',
      botao: 'Responder',
    },
    // Also on the agenda and on the page of the job (components/pro/ReceivingNotice.tsx)
    receber: {
      titulo: 'Você tem um serviço marcado',
      texto: 'O cliente só paga pelo app depois que você disser onde quer receber.',
      emAnalise: 'Os seus dados para receber estão em análise. O cliente só paga pelo app depois da aprovação.',
      botao: 'Cadastrar',
    },
    pedidos: { texto: 'Veja o que o cliente precisa e diga quanto você cobra.' },
    bairros: { titulo: 'Diga onde você está', texto: 'Sem isso você não recebe pedidos.', botao: 'Dizer onde estou' },
    horarios: { titulo: 'Diga quando você pode atender', texto: 'O cliente escolhe entre os seus dias e horários.', botao: 'Escolher os horários' },
    preco: { titulo: 'Coloque o seu preço', texto: 'O cliente vê o valor na sua página.', botao: 'Colocar o preço' },
    // Nobody is told when the answer comes (the notices are off): the person has to come back
    analise: { titulo: 'O seu cadastro está em análise', texto: 'Volte aqui para ver a resposta.', botao: 'Ver o meu cadastro' },
    liberacao: { titulo: 'Falta a equipe conferir a sua profissão', texto: 'Volte aqui para ver a resposta.', botao: 'Ver o meu cadastro' },
    enquanto: { horarios: 'Enquanto espera, diga quando você pode atender.', preco: 'Enquanto espera, coloque o seu preço.' },
    pronto: { titulo: 'Está tudo pronto', texto: 'Nenhum pedido novo agora. Quando chegar, ele aparece aqui.' },
    desligado: { titulo: 'Você não está recebendo pedidos novos', texto: 'Você escolheu assim. Para voltar a receber, abra os pedidos.' },
  },
} as const;
