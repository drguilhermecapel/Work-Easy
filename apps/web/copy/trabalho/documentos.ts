import type { VerificationStep } from '../../catalog/types';
import type { DocumentPart } from '../../services/verificationPlan';

// Texts of the camera steps and of the background-check guide (plan QT-04). Convention in docs/arquitetura/textos.md.
// The privacy lines say what the system does today: the files leave with the account, and a certificate whose consent
// was withdrawn leaves after 30 days (background-check-purge).

export const documentos = {
  criado: 'Pronto, o seu cadastro foi criado.',
  passo: (atual: number, total: number) => `Passo ${atual} de ${total}`,
  partes: {
    documento: { titulo: 'Foto do seu documento', dica: 'RG ou CNH. Procure um lugar claro. O nome e a foto precisam aparecer.' },
    selfie: { titulo: 'Agora uma selfie', dica: 'Olhe para a câmera, sem boné e sem óculos escuros.' },
  } satisfies Record<DocumentPart, { titulo: string; dica: string }>,
  /** Each document by the name a person knows: the title of its step. The admin screens keep the official ones (catalog/labels.ts). */
  nomes: {
    documento_selfie: 'Documento com foto e selfie',
    cadastro_fiscal: 'Foto do seu CPF',
    registro_profissional: 'Registro da sua profissão',
    antecedentes: 'Certidão de antecedentes',
    certificado_curso: 'Certificado do seu curso',
    cnh: 'Foto da sua CNH',
    licenca_orgao: 'Licença ou alvará',
    seguro_rc: 'Seguro de responsabilidade civil',
  } satisfies Record<VerificationStep, string>,
  /** What has to show in each file. The photo document has its own, above, and the certificate has a guide, below. */
  dicas: {
    cadastro_fiscal: 'Mostre a frente do documento com o número. Se você tem MEI ou empresa, envie o cartão do CNPJ.',
    registro_profissional: 'Envie a carteira do conselho ou um comprovante com o seu nome e o número.',
    certificado_curso: 'Envie o certificado do curso da sua profissão.',
    cnh: 'Mostre a frente da CNH, com o nome, a foto e a validade.',
    licenca_orgao: 'Envie a licença ou o alvará do seu trabalho, com o nome e a validade.',
    seguro_rc: 'Envie o comprovante do seguro, com o nome e a validade.',
  } as Partial<Record<VerificationStep, string>>,
  /** The course by its name. The policies only say that there is one; this is the one their notes require by name. */
  cursos: {
    'eletricista-residencial-e-comercial': 'Envie o certificado do curso NR-10, de segurança com eletricidade.',
  } as Partial<Record<string, string>>,
  recusado: (motivo: string) => `A equipe pediu para enviar de novo: ${motivo}`,
  recusadoSemMotivo: 'A equipe pediu para enviar de novo.',

  camera: 'Abrir a câmera',
  arquivo: 'Escolher um arquivo',
  privacidade: 'Só você e a equipe que analisa o cadastro veem este arquivo. Ele fica guardado até você excluir a conta.',
  privacidadeCertidao: 'Só você e a equipe que analisa o cadastro veem este arquivo. Ele fica guardado até você excluir a conta ou retirar a autorização.',
  ficouBoa: 'Ficou boa?',
  arquivoCerto: 'É este arquivo?',
  usar: 'Usar esta',
  usarArquivo: 'Usar este',
  tirarOutra: 'Tirar outra',
  escolherOutro: 'Escolher outro',
  enviando: 'Enviando…',
  previa: 'A foto que você escolheu',
  semPrevia: (nome: string) => `Arquivo escolhido: ${nome}`,
  tipoErrado: 'Envie uma foto ou um PDF.',
  tipoErradoFoto: 'Envie uma foto.',
  fotoRuim: 'Não deu para usar esta foto. Tire outra.',
  grande: 'O arquivo passou de 10 MB. Escolha um menor.',

  tudoPronto: 'Falta só enviar',
  tudoProntoTexto: 'Já temos tudo para a análise.',
  depoisEnvie: 'Depois, envie o cadastro',
  enviar: 'Enviar cadastro',
  enviadoTitulo: 'Cadastro enviado',
  // Nobody is told when the answer comes (the notices are off): the person has to come back
  enviadoTexto: 'A equipe vai conferir os seus dados. Volte aqui para ver a resposta.',
  recebidoTitulo: 'Recebemos o que faltava',
  recebidoTexto: 'A equipe vai conferir. Os pedidos só chegam depois disso. Volte aqui para ver a resposta.',
  aprovadoTitulo: 'O seu cadastro foi aprovado',
  faltaAbaixo: 'Ainda falta enviar o que está abaixo.',
  chegou: 'Recebemos o arquivo',
  chegouTexto: 'Só não deu para carregar o próximo passo. Verifique a internet.',
  continuar: 'Continuar',
  carregando: 'Carregando…',
  registroTitulo: 'Confira o seu registro',
  registroRecusado: 'O número do seu registro foi recusado. Veja se o número e o estado estão certos.',
  corrigirRegistro: 'Corrigir o registro',
  bairrosTitulo: 'Diga onde você está',
  semBairro: 'Escolha o seu bairro ou a sua cidade. Sem isso você não recebe pedidos.',
  escolherBairros: 'Dizer onde estou',
  proximo: 'Seu próximo passo',
  nadaAgora: 'Você não precisa fazer nada agora.',
  verEnviados: 'Ver o que já enviei',
  pessoa: 'Falar com uma pessoa',
  pessoaMensagem: 'Olá! Preciso de ajuda com o meu cadastro no WorkEasy.',

  antecedentes: {
    oQueE: 'É um documento do governo que mostra se há registro de crime no seu nome. A sua profissão pede.',
    retirada: 'Você retirou a autorização. A certidão enviada será removida. Para trabalhar nesta profissão, autorize e envie outra.',
    pergunta: 'Você já tem a certidão de antecedentes?',
    jaTenho: 'Já tenho',
    jaTenhoDetalhe: 'Quero enviar agora',
    aindaNao: 'Ainda não',
    aindaNaoDetalhe: 'Quero tirar agora, é grátis',

    comoTitulo: 'Como tirar a certidão',
    como: ['Abra o site oficial, da Polícia Federal.', 'Preencha os seus dados e baixe a certidão.', 'Volte para esta tela e toque em "Já baixei a certidão".'],
    site: 'Abrir o site oficial',
    novaJanela: 'abre em outra janela',
    baixei: 'Já baixei a certidão',
    estado: 'Por agora, esta certidão basta. A equipe pode pedir depois a do seu estado.',

    envioTitulo: 'Envie a certidão',
    naoTenho: 'Ainda não tenho a certidão',
    autorizo: 'Autorizo o WorkEasy a usar a certidão para analisar o meu cadastro.',
    lerTudo: 'Ler texto completo',
    marque: 'Marque a autorização para enviar a certidão.',
    textoTitulo: 'Uso da certidão de antecedentes',
    texto: [
      'Autorizo o WorkEasy a usar a certidão de antecedentes para analisar o meu cadastro.',
      'Posso retirar a autorização em Minha conta. A certidão já enviada é removida 30 dias depois da retirada.',
      'A retirada fica registrada. Até a remoção, as mesmas pessoas podem ver a certidão.',
      'Posso remover a certidão no cadastro enquanto ele estiver em rascunho e ela não tiver sido analisada.',
      'Depois do envio para análise, não consigo removê-la. Excluir a minha conta também apaga a certidão.',
    ],
  },
} as const;
