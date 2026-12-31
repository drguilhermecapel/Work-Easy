// Texts of the registration of who wants to work, one question per screen (pages/pro/CadastroRapido.tsx, plan QT-02).
// Convention in docs/arquitetura/textos.md. No promise of requests or of a deadline.

export const cadastroRapido = {
  semCorridas: 'Ainda não abrimos para motoristas. Escolha outro trabalho que você faz.',
  titulo: 'Quero trabalhar',
  abertura: (perguntas: number) => `São ${perguntas} perguntas. Depois, a gente pede fotos dos seus documentos.`,

  oQue: 'O que você faz?',
  oQueExemplo: 'Ex.: faço faxina',
  oQueAtalhos: 'Ou toque em uma opção:',
  oQueOpcoes: 'Toque no que você faz:',
  entendi: (ocupacao: string) => `Entendi: ${ocupacao}.`,
  semResultado: 'Não achamos. Escreva de outro jeito ou procure na lista completa.',
  semBusca: 'A busca não abriu. Procure na lista completa.',
  oQueFalta: 'Escreva o que você faz.',
  /** Something was typed and nothing chosen: true with options on the screen, and also when nothing was found. */
  oQueToque: 'Toque em uma opção ou procure na lista completa.',
  lista: 'Procurar na lista completa',
  fecharLista: 'Fechar a lista completa',
  listaRotulo: 'Escreva ou escolha por categoria',

  registro: 'Qual é o número do seu registro?',
  registroTexto: (conselho: string) => `Este trabalho pede um registro${conselho && `: ${conselho}`}.`,
  registroSem: 'A equipe vai conferir. Se você não tem, toque em Voltar e escolha outro trabalho.',
  registroNumero: 'Número do registro',
  registroNumeroErro: 'Escreva o número do registro, ou toque em Voltar e escolha outro trabalho.',
  registroEstado: 'Estado do registro',
  registroEstadoErro: 'Escolha o estado do registro.',

  outros: 'Você também faz outros serviços?',
  outrosAjuda: 'Toque em todos os que você faz. Se faz só um, toque em "Continuar".',
  outrosOpcoes: 'Outros serviços',
  outrosProcurar: 'Procurar outro serviço',
  outrosEntrou: (ocupacao: string) => `${ocupacao} entrou na sua lista.`,
  outrosJaEsta: (ocupacao: string) => `${ocupacao} já está na sua lista.`,
  outrosJaPrincipal: (ocupacao: string) => `${ocupacao} já é a sua profissão principal.`,
  outrosLimite: 'O limite é de 10 serviços. Tire um da lista para escolher outro.',
  outrosPedeRegistro: (ocupacao: string) => `${ocupacao} pede um registro. Termine o cadastro e depois adicione este serviço em "Seu cadastro".`,
  outrosFechados: (ocupacoes: string) => `Ainda não abrimos pedidos para: ${ocupacoes}. Eles ficam guardados no seu cadastro, e não temos data.`,

  onde: 'Onde você está?',
  ondeAjuda: 'Diga o seu bairro ou a sua cidade. Os pedidos podem vir de toda São Paulo e região, e você escolhe quais responder.',
  ondeErro: 'Escreva o seu bairro ou a sua cidade e toque no lugar certo.',

  nome: 'Qual é o seu nome?',
  nomeAjuda: 'É o nome que os clientes vão ver.',
  nomeErro: 'Escreva o seu nome.',
  nomeLongoErro: 'Escreva um nome mais curto.',

  celular: 'Qual é o seu celular?',
  celularExemplo: '(11) 91234-5678',
  celularAjuda: 'É para falar com você sobre o cadastro e os serviços combinados.',
  celularErro: 'Escreva um celular com DDD, como (11) 91234-5678.',

  /** "Continuar" was tapped before what this question needs arrived, or when it did not arrive. */
  aindaCarregando: 'Só um instante. Toque de novo em alguns segundos.',
  tenteDeNovo: 'Toque em "Tentar de novo".',

  entrarAviso: 'Falta só entrar com o seu e-mail. As respostas ficam guardadas.',
  criar: 'Criar meu cadastro',
  criando: 'Criando o seu cadastro…',
  criado: 'O seu cadastro foi criado. Toque em "Continuar".',

  esperaTitulo: 'Este trabalho ainda não abriu',
  esperaTexto: (ocupacao: string) => `Começamos por poucos serviços. ${ocupacao} ainda não abriu, e não temos data.`,
  esperaSemDocumento: 'Guardamos o seu nome, o que você faz, onde você está e o celular. Não pedimos documento.',
  entrarNaLista: 'Entrar na lista de espera',

  outraConta: 'Já tem cadastro profissional em outra conta?',
  sessao: (login: string) => `Você entrou com ${login}. Use a conta já aprovada para acessar seus recebimentos.`,
  trocar: 'Sair e entrar com a conta profissional',
  naListaTitulo: 'Você está na lista de espera',
  naListaTexto: (ocupacao: string, bairro: string) => `${ocupacao}${bairro && `, em ${bairro}`}. Ainda não há data para abrir.`,
  abriuTitulo: 'Você já pode se cadastrar',
  abriuTexto: (ocupacao: string, bairro: string) => `As suas respostas estão guardadas: ${ocupacao}, em ${bairro}.`,
  abriuBotao: 'Terminar meu cadastro',
  mudar: 'Mudar minhas respostas',
  sair: 'Sair da lista',
  jaNaLista: (ocupacao: string) => `Você está na lista de espera: ${ocupacao}.`,
  voltarLista: 'Voltar para a lista',
} as const;
