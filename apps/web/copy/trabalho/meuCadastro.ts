import { plural } from '../plural';

// Texts of /pro/cadastro for who already sent the registration: a short list and one screen for each part, with an
// address of its own (?parte=bairros). Convention in docs/arquitetura/textos.md.

export const meuCadastro = {
  titulo: 'Seu cadastro',
  /** The row in the list and the title of the screen it opens. The registry has no row: only a refusal leads to it. */
  partes: {
    nome: 'Nome e apresentação',
    bairros: 'Bairros onde trabalho',
    documentos: 'Documentos',
    registro: 'Registro da sua profissão',
  },
  mudar: 'Quer mudar alguma coisa?',
  /** Who answered the questions signed out, and the account that signed in had a registration. */
  jaTinha: 'Você já tem um cadastro. Ele continua como estava.',
  oQueFaz: (nomes: string) => `O que você faz: ${nomes}. Se estiver errado, fale com uma pessoa.`,
  quantosBairros: (n: number) => plural(n, { zero: 'Nenhum bairro escolhido', one: '1 bairro', other: '# bairros' }),
  tudoEnviado: 'Tudo enviado',
  faltaEnviar: 'Falta enviar',
  verPagina: 'Ver minha página',

  aprovadoTexto: 'Quando houver um pedido para você, ele aparece em Pedidos.',
  semPedidos: 'Você escolheu não receber pedidos novos. Para mudar, toque em "Nome e apresentação".',
  faltaProfissao: 'Falta a equipe conferir a sua profissão. Volte aqui para ver a resposta.',
  suspensoTitulo: 'O seu cadastro está suspenso',
  suspensoTexto: 'Os clientes não veem a sua página e você não recebe pedidos. Fale com uma pessoa da equipe para entender o motivo.',

  nome: {
    nome: 'Nome',
    nomeDica: 'É o nome que os clientes vão ver.',
    nomeErro: 'Escreva o seu nome.',
    apresentacao: 'Apresentação',
    apresentacaoDica: 'Conte o que você faz e há quanto tempo. Os clientes leem na sua página.',
    receber: 'Receber pedidos novos de clientes',
    receberDica: 'Sem esta marca, você não vê nem responde pedidos novos. O que já foi combinado continua.',
    salvar: 'Salvar',
    salvando: 'Salvando…',
    faltaSalvar: 'Falta salvar o que você mudou.',
    salvo: 'Pronto, está salvo.',
  },

  bairros: {
    texto: 'Você só recebe pedidos dos bairros marcados. Cada toque já fica salvo.',
    marcados: (n: number) => plural(n, { zero: 'Nenhum bairro marcado.', one: '1 bairro marcado.', other: '# bairros marcados.' }),
    procurar: 'Procure um bairro',
    exemplo: 'Exemplo: Vila Madalena',
    naoAchamos: 'Não achamos esse bairro na cidade de São Paulo. Só atendemos nessa cidade. Tente o nome de um bairro maior por perto.',
    zona: (zona: string | null) => (zona === null ? 'Outros bairros' : zona === 'Centro' ? zona : `Zona ${zona}`),
    /** What a closed zone tells: the names when they are few, or how many. */
    resumo: (nomes: readonly string[], total: number) =>
      nomes.length === 0
        ? 'Nenhum marcado'
        : nomes.length === total
          ? 'Todos marcados'
          : nomes.length > 3
            ? `${nomes.length} de ${total} marcados`
            : nomes.join(', '),
    pronto: 'Pronto',
  },

  documentos: {
    texto: 'Só você e a equipe que analisa o cadastro veem estes arquivos. Toque em um para enviar outro.',
    nenhum: 'A sua profissão não pede documentos.',
    estados: { missing: 'Falta enviar', submitted: 'Enviado', accepted: 'Aceito', rejected: 'Recusado. Envie outro.' },
    semAutorizacao: 'Falta a sua autorização',
    /** The step says "Agora uma selfie", which only makes sense in its turn. */
    selfie: 'Sua selfie',
    enviadoEm: (dia: string) => `Enviado em ${dia}.`,
    enviarOutro: 'Enviar outro',
    recebido: 'Pronto, recebemos o arquivo.',
    removido: 'O arquivo foi removido.',
    remover: 'Remover',
    removerPergunta: 'Remover este arquivo?',
    removerSim: 'Sim, remover',
  },

  registro: {
    texto: (profissao: string) => `A equipe não conseguiu confirmar o seu registro de ${profissao}. Confira o número e o estado.`,
    numero: 'Número do registro',
    numeroErro: 'Escreva o número do registro.',
    estado: 'Estado do registro',
    estadoErro: 'Escolha o estado do registro.',
    igualErro: 'Mude o número ou o estado. Se estiver certo, fale com uma pessoa.',
    enviar: 'Enviar de novo',
    enviando: 'Enviando…',
    recebidoTitulo: 'Recebemos o seu registro',
    recebidoTexto: 'A equipe vai conferir de novo. Volte ao seu cadastro para ver a resposta.',
    pronto: 'Pronto',
  },
} as const;
