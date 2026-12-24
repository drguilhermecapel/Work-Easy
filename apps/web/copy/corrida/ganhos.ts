// Plan DM-10: the driver's earnings. Apart from motorista.ts, so that these texts load only with the screen that shows
// them. No text says when the money arrives: the transfer does not depend on this screen.

export const ganhos = {
  titulo: 'Meus ganhos',
  ver: 'Ver meus ganhos',
  voltar: 'Voltar',
  carregando: 'Somando seus ganhos…',
  tentar: 'Tentar de novo',
  hoje: 'Hoje',
  semana: 'Esta semana',
  desdeSegunda: 'Desde segunda-feira, já sem a comissão.',
  aReceber: 'A receber',
  aReceberDica: 'Tudo o que você já ganhou e ainda não foi pago.',
  aDevolver: 'A devolver',
  aDevolverDica: 'Uma devolução foi maior do que o seu saldo.',
  emApuracao: 'Em apuração',
  emApuracaoDica: 'Nossa equipe está conferindo. Este valor não entra no total a receber.',
  semValor: (n: number) => (n === 1 ? '1 corrida ainda sem valor' : `${n} corridas ainda sem valor`),
  corridas: 'Corridas de hoje',
  vazio: 'Nenhuma corrida hoje.',
  cancelada: 'Corrida cancelada',
  corrida: 'Corrida',
  ajuste: 'Ajuste de outra corrida',
  valorDepois: 'Valor a definir',
  situacao: { pago: 'Pago', receber: 'A receber', apuracao: 'Em apuração' },
  resumoHoje: (valor: string, n: number) => `Hoje você já fez ${valor} em ${n === 1 ? '1 corrida' : `${n} corridas`}.`,
} as const;
