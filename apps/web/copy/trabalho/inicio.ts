import type { DocumentPart } from '../../services/verificationPlan';

// Home of who works: one card with the next step (plan QT-07). Convention in docs/arquitetura/textos.md.

export const inicio = {
  titulo: 'Início',
  proximo: 'Seu próximo passo',
  hoje: 'Hoje',
  nadaHoje: 'Nenhum atendimento hoje.',
  verAgenda: 'Ver a agenda',
  pedidos: 'Pedidos',
  semPedidos: 'Nenhum pedido novo nos seus bairros agora.',
  esperam: (n: number) => (n === 1 ? '1 pedido espera a sua proposta.' : `${n} pedidos esperam a sua proposta.`),
  verPedidos: 'Ver pedidos',
  verPagina: 'Ver minha página',
  motivo: (texto: string) => `O que a equipe pediu: ${texto}`,
  ajudaMensagem: 'Olá! Preciso de ajuda com o meu cadastro no WorkEasy.',

  passos: {
    comecar: { titulo: 'Crie o seu cadastro', texto: 'São poucas respostas e, depois, duas fotos.', botao: 'Começar' },
    suspenso: {
      titulo: 'O seu cadastro está suspenso',
      texto: 'Você não recebe pedidos por enquanto. Fale com a equipe para saber o motivo e o que fazer.',
      botao: 'Falar com uma pessoa',
    },
    registro: {
      titulo: 'O número do seu registro foi recusado',
      texto: (ocupacao: string) => `É o registro de ${ocupacao}. Mande o número certo para a equipe.`,
      botao: 'Falar com uma pessoa',
    },
    refazer: { titulo: (item: string) => `Envie de novo: ${item}`, texto: 'A equipe não conseguiu aceitar o que você enviou.', botao: 'Enviar de novo' },
    autorizacao: {
      titulo: 'Autorize o uso da certidão',
      texto: 'Você retirou a autorização. Para trabalhar nesta ocupação, autorize e envie outra.',
      botao: 'Abrir',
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
    receber: {
      titulo: 'Diga onde você quer receber',
      texto: 'Você tem um serviço marcado. O cliente só consegue pagar depois disso.',
      botao: 'Cadastrar',
    },
    bairros: { titulo: 'Escolha onde você atende', texto: 'Sem isso você não recebe pedidos.', botao: 'Escolher os bairros' },
    horarios: { titulo: 'Diga quando você pode atender', texto: 'O cliente escolhe entre os seus dias e horários.', botao: 'Escolher os horários' },
    preco: { titulo: 'Coloque o seu preço', texto: 'O cliente vê o valor na sua página.', botao: 'Colocar o preço' },
    analise: { titulo: 'O seu cadastro está em análise', texto: 'Você não precisa fazer nada agora.', botao: 'Ver o meu cadastro' },
    liberacao: {
      titulo: 'Falta a equipe liberar a sua ocupação',
      texto: 'Já temos o que precisamos. Os pedidos chegam depois disso.',
      botao: 'Ver o meu cadastro',
    },
    enquanto: { horarios: 'Enquanto espera, diga quando você pode atender.', preco: 'Enquanto espera, coloque o seu preço.' },
    pronto: { titulo: 'Você está pronto para trabalhar', botao: 'Ver pedidos' },
  },
} as const;
