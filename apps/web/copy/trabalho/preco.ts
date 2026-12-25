// "Quanto você cobra?" (/pro/servicos on the simple screens): one number and how it is charged. Convention in
// docs/arquitetura/textos.md.

export const preco = {
  titulo: 'Quanto você cobra?',
  campo: (moeda: string) => `Seu preço (${moeda})`,
  falta: 'Escreva o seu preço.',
  errado: 'Escreva só o valor. Por exemplo: 180,00.',
  trabalho: 'Para qual trabalho?',
  unidade: 'Esse preço é:',
  unidadeUnica: (unidade: string) => `Esse preço é ${unidade}.`,
  faltaUnidade: 'Toque em uma das opções.',
  salvar: 'Salvar o preço',
  salvando: 'Salvando…',
  cancelar: 'Cancelar',

  nome: 'Nome do serviço',
  nomeDica: 'Assim o cliente sabe a diferença entre os seus preços.',
  faltaNome: 'Escreva o nome do serviço.',
  incluso: 'O que está incluso (opcional)',
  tempo: 'Quanto tempo leva (opcional)',
  tempoDica: 'Sem essa resposta, o cliente marca 1 hora.',
  tempoNaoDito: 'Não sei dizer',
  maximo: (moeda: string) => `Até quanto pode chegar (${moeda}, opcional)`,
  maximoDica: 'Só se o valor muda de um serviço para outro.',
  maximoMenor: 'Este valor precisa ser maior que o seu preço.',
  mostrar: 'Mostrar este preço na minha página',
  apagar: 'Apagar este preço',
  apagarPergunta: 'Apagar este preço?',
  apagarSim: 'Sim, apagar',

  salvo: 'Pronto. O seu preço foi salvo.',
  salvoVisivel: 'Os clientes já veem esse preço na sua página.',
  salvoDepois: 'Os clientes veem esse preço depois da aprovação do seu cadastro.',
  apagado: 'Pronto. Este preço foi apagado.',
  proximo: 'Ver o próximo passo',

  leva: (tempo: string) => `Leva ${tempo}.`,
  escondido: 'Este preço não aparece na sua página.',
  mudar: 'Mudar o preço',
  mudarDe: (nome: string) => `Mudar o preço de ${nome}`,
  outro: 'Colocar outro preço',

  semTrabalho: 'Primeiro diga com o que você trabalha.',
  abrirCadastro: 'Abrir o cadastro',
} as const;
