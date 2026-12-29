import type { DriverFileKind } from '../../services/driverDossier';

// Texts of the driver's registration in steps (plan DM-11). Convention in docs/arquitetura/textos.md. The title says it
// in plain words; the official name of the paper comes in the help. The date is a forecast, never a promise.

const SO_A_EQUIPE = 'Só você e a equipe que analisa o cadastro veem esta foto.';
const PASSAGEIRO_VE = 'O passageiro vê esta foto enquanto a corrida dele estiver acontecendo.';

export const cadastro = {
  titulo: 'Seu cadastro de motorista',
  carregando: 'Carregando seu cadastro…',
  voltar: 'Voltar',
  fechado: 'O cadastro de motoristas ainda não abriu.',
  teste: 'Teste: nenhuma corrida é real e nenhum documento é pedido.',

  autorizacao: 'Você já tem a autorização da prefeitura para dirigir por aplicativo?',
  autorizacaoDica: 'Ela se chama CONDUAPP. Você vai precisar do número e de uma foto.',
  jaTenho: 'Já tenho',
  aindaNaoTenho: 'Ainda não tenho',
  semAutorizacao: [
    'Em São Paulo, você não pede essa autorização na prefeitura. Quem pede é o aplicativo onde você já dirige.',
    'O WorkEasy ainda não faz esse pedido. Quando você tiver o número, volte aqui.',
  ],
  outrosServicos: 'Enquanto isso, prestar outros serviços',
  carro: 'Qual é o tipo do seu carro?',
  nome: 'Que nome o passageiro deve ver?',
  nomeDica: 'Seu nome e um sobrenome bastam.',
  numero: 'Qual é o seu número de motorista na prefeitura?',
  numeroDica: 'Está na autorização da prefeitura, chamada CONDUAPP.',
  modelo: 'Qual é o modelo do carro?',
  modeloDica: 'Marca e modelo, como está no documento do carro.',
  placa: 'Qual é a placa do carro?',
  placaDica: 'São 7 letras e números, sem traço.',
  placaErrada: 'Confira a placa. Exemplo: ABC1D23.',
  cor: 'Qual é a cor do carro?',
  uso: 'Podemos usar os seus dados?',
  usoTexto: [
    'A equipe usa os dados e as fotos só para analisar o seu cadastro.',
    'O passageiro vê seu nome, seu número na prefeitura, seu rosto, o carro e a placa durante a corrida.',
  ],
  guarda: (dias: number) => `Guardamos os dados por ${dias} dias. Se forem aprovados, o prazo começa quando os documentos vencerem.`,
  pausa: 'Você não recebe corridas até a nova resposta.',
  aceito: (versao: string) => `Li e aceito o uso dos meus dados (versão ${versao}).`,
  lerTudo: 'Ler os textos de privacidade',
  /** Said when "Continuar" comes too early. */
  falta: {
    autorizacao: 'Toque em "Já tenho" ou "Ainda não tenho".',
    semAutorizacao: 'Sem essa autorização, o cadastro não pode seguir.',
    name: 'Escreva o seu nome.',
    number: 'Escreva o seu número na prefeitura.',
    model: 'Escreva a marca e o modelo do carro.',
    plate: 'Escreva a placa do carro. Exemplo: ABC1D23.',
    color: 'Escolha a cor do carro.',
    uso: 'Para seguir, marque "Li e aceito".',
  },
  salvar: 'Salvar e continuar',
  enviarCarro: 'Enviar para análise',

  foto: (atual: number, total: number) => `Foto ${atual} de ${total}`,
  imagem: 'Se o documento está no celular, envie uma imagem da tela.',
  tipoErrado: 'Envie uma foto JPG ou PNG.',
  grande: 'A foto passou de 8 MB. Escolha uma menor.',
  enviada: 'Esta foto já foi enviada.',
  continuar: 'Continuar',
  trocar: 'Trocar foto',
  fotos: {
    driver_photo: { nome: 'Foto do seu rosto', dica: 'Olhe para a câmera, sem boné e sem óculos escuros.', quemVe: PASSAGEIRO_VE },
    driver_license: { nome: 'Sua CNH', dica: 'Precisa aparecer que você pode dirigir a trabalho. Na CNH, isso se chama EAR.', quemVe: SO_A_EQUIPE },
    municipal_permit: { nome: 'Autorização da prefeitura para você', dica: 'É o CONDUAPP. Se você tem dispensa, envie a dispensa.', quemVe: SO_A_EQUIPE },
    vehicle_photo: { nome: 'Foto do carro', dica: 'Mostre a frente do carro, com a placa aparecendo.', quemVe: PASSAGEIRO_VE },
    vehicle_license: { nome: 'Documento do carro', dica: 'É o licenciamento deste ano, chamado CRLV.', quemVe: SO_A_EQUIPE },
    vehicle_certificate: { nome: 'Autorização da prefeitura para o carro', dica: 'É o CSVAPP, ou o documento que a prefeitura deu para o carro.', quemVe: SO_A_EQUIPE },
    insurance: { nome: 'Seguro do carro', dica: 'Envie a página que mostra o seu nome, a placa e a validade.', quemVe: SO_A_EQUIPE },
  } satisfies Record<DriverFileKind, { nome: string; dica: string; quemVe: string }>,

  conferir: 'Confira e envie',
  dados: 'Seus dados',
  corrigirDados: 'Corrigir meus dados',
  suasFotos: 'Suas fotos',
  trocarEsta: (nome: string) => `Trocar: ${nome}`,
  enviar: 'Enviar para análise',

  analise: 'Cadastro em análise',
  analiseTexto: 'Recebemos tudo. Você não precisa fazer nada agora.',
  voltarAqui: 'A resposta aparece nesta tela.',
  atualizar: 'Atualizar',

  devolvido: 'Falta corrigir seu cadastro',
  motivo: (texto: string) => `A equipe escreveu: ${texto}`,
  refazer: 'Envie de novo só isto:',
  soDados: 'As fotos foram aceitas. Confira os seus dados.',
  corrigir: 'Corrigir agora',
  recomecar: 'Você vai preencher o cadastro de novo.',
  comecarDeNovo: 'Começar de novo',

  aprovado: 'Cadastro aprovado',
  aprovadoTexto: 'Você já pode ficar online.',
  dirigir: 'Ir para a tela de dirigir',
  vencido: 'Seu cadastro venceu',
  vencidoTexto: 'Envie os documentos novos para voltar a dirigir.',
  atualizarDocumentos: 'Atualizar documentos',
} as const;
