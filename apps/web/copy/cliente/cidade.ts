// Texts of the city question (components/cliente/CityInterest.tsx, plan SC-07).
// Convention in docs/arquitetura/textos.md. Nothing may suggest the service exists outside the region of São Paulo.

export const cidade = {
  abrir: 'É de outra cidade?',
  titulo: 'Qual é a sua cidade?',
  estado: 'Estado',
  cidade: 'Cidade',
  cidadeAjuda: 'Ex.: Campinas',
  registrar: 'Anotar minha cidade',
  registrando: 'Anotando…',
  faltaEstado: 'Escolha o estado.',
  faltaCidade: 'Escreva o nome da cidade.',
  honesto: 'Hoje atendemos só São Paulo e a região metropolitana. Sua cidade ficou anotada.',
  servida: 'A gente atende a sua cidade: pode pedir aqui mesmo.',
  semDado: 'Guardamos só o nome da cidade, nada sobre você.',
  fechar: 'Fechar',
  estados: {
    AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal',
    ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais',
    PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte',
    RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
  },
} as const;
