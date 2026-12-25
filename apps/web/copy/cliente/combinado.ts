// Texts of choosing the time, the address and the contact after the accept (plan SC-08): components/cliente/
// SlotPicker.tsx, LiveAccept.tsx, BookingAddressSheet.tsx, ContactBlock.tsx and BookingAgreement.tsx.
// Convention in docs/arquitetura/textos.md. No promise of a deadline (test/claims-guard.test.ts).

export const combinado = {
  // Choosing the time
  quando: 'Quando o profissional pode ir?',
  buscando: 'Procurando horários livres…',
  horariosLivres: 'Horários livres na agenda do profissional',
  semAgenda: 'Não achamos horário livre na agenda dos próximos dias. Escolha o dia e o período, e o profissional confirma com você.',
  toqueAceita: 'Ao tocar num horário, você escolhe este profissional e as outras respostas são recusadas.',
  outroDia: 'Outro dia',
  outroHorario: 'Outro dia ou horário',
  dia: 'Dia',
  nenhumNoDia: 'Nenhum horário livre neste dia. Escolha outro dia.',
  periodos: { manha: 'Manhã, das 8h às 12h', tarde: 'Tarde, das 13h às 17h', noite: 'Noite, das 18h às 21h' },
  aceitando: 'Confirmando…',
  voltar: 'Voltar',

  // Phone, asked once
  telefoneTitulo: 'Seu celular',
  telefoneTexto: 'O profissional usa este número para falar com você sobre o serviço.',
  telefoneInvalido: 'Confira o número com o DDD.',

  // Address
  enderecoTitulo: 'Qual o endereço?',
  enderecoTexto: 'O profissional vê o endereço só depois de você escolher, e só enquanto o serviço está marcado.',
  rua: 'Rua ou avenida',
  numero: 'Número',
  complemento: 'Complemento (opcional)',
  referencia: 'Ponto de referência (opcional)',
  faltaRua: 'Escreva o nome da rua.',
  faltaNumero: 'Escreva o número. Se não tem, escreva 0.',
  salvar: 'Salvar endereço',
  salvando: 'Salvando…',
  salvo: 'Endereço salvo.',
  mudar: 'Mudar endereço',
  depois: 'Informar depois',

  // After the accept
  aceitoTitulo: 'Pronto, profissional escolhido.',
  verAtendimento: 'Ver o combinado',

  // The agreement
  combinadoTitulo: 'O combinado',
  quem: 'Quem',
  quandoRotulo: 'Quando',
  onde: 'Onde',
  quanto: 'Quanto',
  semEndereco: 'Endereço ainda não informado.',
  semEnderecoCliente: 'O cliente ainda não informou o endereço.',
  enderecoFalhou: 'Não deu para carregar o endereço.',
  tentar: 'Tentar de novo',
  enderecoComplemento: (complemento: string) => `Complemento: ${complemento}`,
  enderecoReferencia: (referencia: string) => `Referência: ${referencia}`,

  // Contact
  contatoTitulo: 'Falar com o profissional',
  contatoTituloCliente: 'Falar com o cliente',
  whatsapp: 'Conversar no WhatsApp',
  ligar: 'Ligar',
  semTelefone: 'O profissional vai entrar em contato com você.',
  telefoneFalhou: 'Não deu para carregar o telefone.',
  semTelefoneCliente: 'O cliente ainda não informou um celular.',
  mensagem: (servico: string, quando: string) => `Olá! Sobre o serviço de ${servico} marcado para ${quando}, pelo WorkEasy.`,
} as const;
