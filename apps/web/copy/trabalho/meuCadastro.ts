// Texts of /pro/cadastro for who already sent the registration: a short list and one screen for each part, with an
// address of its own (?parte=bairros). Convention in docs/arquitetura/textos.md.

export const meuCadastro = {
  titulo: 'Seu cadastro',
  /** The row in the list and the title of the screen it opens. The registry has no row: only a refusal leads to it. */
  partes: {
    servicos: 'O que você faz',
    nome: 'Nome e apresentação',
    bairros: 'Onde você está',
    documentos: 'Documentos',
    registro: 'Registro da sua profissão',
  },
  mudar: 'Quer mudar alguma coisa?',
  /** Who answered the questions signed out, and the account that signed in had a registration. */
  jaTinha: 'Você já tem um cadastro. Ele continua como estava.',
  oQueFaz: (nomes: string) => `O que você faz: ${nomes}.`,
  faltaLugar: 'Falta dizer',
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

  servicos: {
    principal: 'Profissão principal',
    principalAjuda: 'É a que aparece primeiro para os clientes. Toque em outra para trocar.',
    outraPrincipal: 'Escolher outra profissão principal',
    outros: 'Outros serviços que você faz',
    outrosAjuda: 'Toque em todos os que você faz. Para tirar um da lista, toque nele de novo.',
    saiu: 'Este serviço saiu da nossa lista. Os clientes não veem mais.',
    juntou: (nome: string) => `Agora faz parte de ${nome}. Escolha ${nome} para os clientes verem você.`,
    registroDe: (ocupacao: string) => `Registro para ${ocupacao}`,
    semRegistro: 'A equipe vai conferir. Se você não tem, tire este serviço da lista.',
    faltaRegistro: (ocupacao: string) => `Escreva o número e escolha o estado do registro para ${ocupacao}.`,
    faltaPrincipal: 'Escolha a sua profissão principal.',
    sai: (ocupacoes: string) => `Ao salvar, sai do seu cadastro: ${ocupacoes}. O preço desse serviço também sai. Se você colocar de novo, a equipe confere outra vez.`,
    entra: (ocupacoes: string) => `A equipe confere antes de os clientes verem: ${ocupacoes}.`,
    emAnalise: 'A equipe está analisando o seu cadastro. Você pode mudar os serviços depois da resposta.',
  },

  lugar: {
    texto: 'Diga onde você está. Os pedidos podem vir de toda São Paulo e região, e você escolhe quais responder.',
    rotulo: 'Seu bairro ou sua cidade',
    falta: 'Escreva o bairro ou a cidade e toque no lugar certo.',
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
    /** Another number, which the team had refused before. */
    jaRecusadoErro: 'A equipe já recusou este número. Se ele estiver certo, fale com uma pessoa.',
    enviar: 'Enviar de novo',
    enviando: 'Enviando…',
    recebidoTitulo: 'Recebemos o seu registro',
    recebidoTexto: 'A equipe vai conferir de novo. Volte ao seu cadastro para ver a resposta.',
    pronto: 'Pronto',
  },
} as const;
