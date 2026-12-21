// Texts of the city question (components/cliente/CityInterest.tsx, plan SC-07).
// Convention in docs/arquitetura/textos.md. Nothing may suggest the service exists outside São Paulo.

export const cidade = {
  abrir: 'Não é de São Paulo?',
  titulo: 'Qual é a sua cidade?',
  estado: 'Estado',
  cidade: 'Cidade',
  cidadeAjuda: 'Ex.: Campinas',
  registrar: 'Registrar minha cidade',
  registrando: 'Registrando…',
  honesto: 'Hoje atendemos só a cidade de São Paulo. Sua cidade ficou anotada.',
  servida: 'Você está em São Paulo: pode pedir aqui mesmo.',
  avisar: 'Quero receber aviso',
  avisarAjuda: 'Avisamos quando chegarmos aí. Para isso, entre na sua conta.',
  entrar: 'Entrar para receber aviso',
  avisado: (nome: string) => `Pronto. Avisamos quando chegarmos a ${nome}.`,
  semDado: 'Sem conta, não guardamos nada sobre você: só somamos 1 à sua cidade.',
  fechar: 'Fechar',
  estados: {
    AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal',
    ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais',
    PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte',
    RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
  },
} as const;
