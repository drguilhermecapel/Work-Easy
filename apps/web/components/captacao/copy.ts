import type { PlatformFacts } from './usePlatformFacts';

// Sentences that carry a number from the platform. Each one has two forms: with the number
// when it was read, and without any number when it was not (demo, unreadable, or not set).

export const PENDING = 'Carregando…';

export const days = (count: number): string => `${count} ${count === 1 ? 'dia' : 'dias'}`;

export const proposalsText = (limit: number | null): string =>
  limit !== null
    ? `Cada pedido recebe até ${limit} ${limit === 1 ? 'proposta' : 'propostas'}.`
    : 'Cada pedido recebe um número limitado de propostas.';

export const commissionText = (commissionEnabled: boolean | null): string => {
  if (commissionEnabled === false) return 'A cobrança está desativada para novas contratações.';
  if (commissionEnabled === true) return 'Cada ocupação exige liberação e aceite das condições. Consulte a área de recebimentos.';
  return 'Confira a disponibilidade e as condições da sua ocupação na área de recebimentos.';
};

export const proRows = (facts: PlatformFacts, loading: boolean): Array<{ term: string; value: string }> => [
  { term: 'Propostas', value: loading ? PENDING : `Sem limite mensal. ${proposalsText(facts.proposalLimit)}` },
  { term: 'Comissão sobre serviços e plantões', value: loading ? PENDING : commissionText(facts.commissionEnabled) },
  {
    term: 'Clientes próprios e escalas internas',
    value: 'Contratações feitas fora do Work Easy ficam sem comissão. Você pode cobrar clientes próprios por Pix, boleto ou cartão após ativar o recebimento. Aplicam-se as tarifas do Asaas.',
  },
];
