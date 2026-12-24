// Texts of a live call for who works (plan SC-12). Convention in docs/arquitetura/textos.md.

export const chamado = {
  titulo: 'Chamando agora',
  ajuda: 'O primeiro que aceitar fica com o serviço.',
  ate: (hora: string) => `Responda até ${hora}.`,
  duracao: (texto: string) => `Duração prevista: ${texto}.`,
  chegar: 'Aceito e chego em até:',
  chegadas: { 30: '30 minutos', 60: '1 hora', 90: '1 hora e meia' },
  aceitar: (tempo: string) => `Aceitar e chegar em até ${tempo}`,
  aceito: 'O serviço é seu. Veja o endereço e o horário na agenda.',
  recusado: 'Pronto. Esta chamada saiu da sua tela.',
} as const;
