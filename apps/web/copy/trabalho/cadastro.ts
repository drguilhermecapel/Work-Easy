// Texts of the one-screen registration of who wants to work (pages/pro/CadastroRapido.tsx, plan QT-02). Convention in
// docs/arquitetura/textos.md. No promise of requests or of a deadline.

export const cadastroRapido = {
  titulo: 'Quero trabalhar',
  abertura: 'Responda 4 perguntas. Você não precisa de documento agora.',

  nome: 'Seu nome',
  nomeAjuda: 'É o nome que os clientes vão ver.',
  nomeErro: 'Escreva o seu nome.',
  nomeLongoErro: 'Escreva um nome mais curto.',

  oQue: 'O que você faz?',
  oQueExemplo: 'Exemplo: faço faxina',
  oQueLegenda: 'É isto?',
  oQueAtalhos: 'Ou toque em uma opção',
  outraCoisa: 'Outra coisa',
  outraCoisaRotulo: 'Procure na lista completa',
  entendi: (ocupacao: string) => `Entendi: ${ocupacao}.`,
  semResultado: 'Não achamos. Escreva de outro jeito ou toque em "Outra coisa".',
  oQueErro: 'Escolha o que você faz.',

  registroTexto: (conselho: string) => `Esta profissão pede o número do registro${conselho ? ` (${conselho})` : ''}. A equipe vai conferir.`,
  registroNumero: 'Número do registro',
  registroNumeroErro: 'Escreva o número do registro.',
  registroEstado: 'Estado do registro',
  registroEstadoErro: 'Escolha o estado do registro.',

  onde: 'Em que bairro você mora ou trabalha?',
  ondeExemplo: 'Exemplo: Saúde',
  ondeLegenda: 'Escolha o bairro',
  semBairro: 'Não achamos esse bairro em São Paulo. Tente o nome de um bairro maior por perto.',
  carregandoBairros: 'Carregando os bairros…',
  ondeErro: 'Escolha o seu bairro.',
  alcance: 'Até onde você vai?',
  alcances: { bairro: 'Só meu bairro', zona: 'Minha zona', cidade: 'São Paulo toda' },

  celular: 'Celular (WhatsApp)',
  celularExemplo: '(11) 91234-5678',
  celularAjuda: 'Usado para falar com você sobre o cadastro e os serviços combinados.',
  celularErro: 'Escreva um celular com DDD, como (11) 91234-5678.',

  entrarAviso: 'Para guardar o cadastro, você entra com o seu e-mail. As respostas ficam aqui.',
  entrar: 'Entrar e continuar',
  criar: 'Criar meu cadastro',
  criando: 'Criando…',

  esperaTitulo: 'Ainda não há pedidos por aqui',
  esperaTexto: (ocupacao: string, bairro: string) =>
    `Começamos por poucos serviços e bairros. ${ocupacao} em ${bairro} ainda não abriu, e não temos data.`,
  esperaSemDocumento: 'Guardamos o seu nome, o que você faz, o bairro e o celular. Não pedimos documento.',
  entrarNaLista: 'Entrar na lista de espera',
  entrando: 'Guardando…',

  naListaTitulo: 'Você está na lista de espera',
  naListaTexto: (ocupacao: string, bairro: string) => `${ocupacao}${bairro && `, em ${bairro}`}. Ainda não há data para abrir.`,
  abriuTitulo: 'Você já pode se cadastrar',
  abriuTexto: (ocupacao: string, bairro: string) => `As suas respostas estão guardadas: ${ocupacao}, em ${bairro}.`,
  abriuBotao: 'Terminar meu cadastro',
  mudar: 'Mudar minhas respostas',
  sair: 'Sair da lista',
  jaNaLista: (ocupacao: string) => `Você está na lista de espera: ${ocupacao}.`,
  voltarLista: 'Voltar para a lista',

  criado: 'Pronto, o seu cadastro foi criado. Siga os passos abaixo até o envio para análise.',
  suaPagina: 'Sua página',
} as const;
