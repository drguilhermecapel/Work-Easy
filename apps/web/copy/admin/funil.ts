// Texts of "Onde as pessoas param" (components/admin/JourneyFunnel.tsx), plan FD-01.

export const funil = {
  title: 'Onde as pessoas param',
  intro: 'Passos de cada jornada, sem saber quem é a pessoa. Abandono é um início sem fim em 30 minutos.',
  off: 'A medição está desligada. Ligue “Medição dos passos” em “O que está ligado”.',
  loading: 'Carregando…',
  empty: 'Nenhum passo registrado no período.',
  caption: 'Inícios, fins, abandonos e tempo mediano por jornada e passo',
  columns: { journey: 'Jornada', step: 'Passo', starts: 'Inícios', finishes: 'Fins', abandons: 'Abandonos', median: 'Tempo mediano' },
  noTime: '—',
  dropped: 'Eventos descartados pelo teto por hora no período:',
  journeys: { pedido: 'Pedir serviço', contratar: 'Contratar', corrida: 'Chamar corrida', entrar: 'Entrar', cadastro: 'Cadastro de profissional', resposta: 'Responder a pedido' },
  steps: {
    jornada: 'Jornada inteira',
    enviado: 'Enviar',
    busca: 'Usar a busca',
    sem_resultado: 'Busca sem resultado',
    oque: 'Dizer o serviço',
    onde: 'Dizer o bairro',
    quando: 'Dizer quando',
    confirmar: 'Conferir',
    novidade: 'Ver a primeira resposta',
    horario: 'Escolher o horário',
    qr: 'Ver o código do Pix',
    pago: 'Pagar',
    confirmado: 'Confirmar o serviço',
    avaliado: 'Avaliar',
    preco: 'Ver o preço',
    pedida: 'Pedir a corrida',
    codigo_enviado: 'Receber o código',
    entrou: 'Digitar o código',
    pedido_visto: 'Ver um pedido',
    proposta_enviada: 'Enviar proposta',
  },
  buscas: {
    title: 'Buscas sem resultado',
    empty: 'Nenhuma palavra repetida no período.',
    rare: 'Buscas com palavras raras, que não aparecem aqui:',
  },
} as const;

/** "45 s" under a minute, "3 min 20 s" above. */
export const duration = (seconds: number): string => {
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
};
