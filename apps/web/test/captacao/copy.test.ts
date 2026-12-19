import { describe, expect, it } from 'vitest';
import { NO_FACTS, nothingRead, type PlatformFacts } from '../../components/captacao/usePlatformFacts';
import { PENDING, commissionText, days, proRows, proposalsText } from '../../components/captacao/copy';

const KNOWN: PlatformFacts = {
  proposalLimit: 3,
  laborLockDays: 2,
  commissionEnabled: false,
};

const rows = (facts: PlatformFacts, loading = false): Record<string, string> =>
  Object.fromEntries(proRows(facts, loading).map(row => [row.term, row.value]));

describe('sentences with a number from the platform', () => {
  it('pluralizes', () => {
    expect(days(1)).toBe('1 dia');
    expect(days(30)).toBe('30 dias');
    expect(proposalsText(1)).toBe('Cada pedido recebe até 1 proposta.');
    expect(proposalsText(3)).toBe('Cada pedido recebe até 3 propostas.');
  });

  it('says the limit exists without a number when it is not known', () => {
    expect(proposalsText(null)).toBe('Cada pedido recebe um número limitado de propostas.');
  });

  it('names the commission only for what was read', () => {
    expect(commissionText(false)).toMatch(/cobrança está desativada/);
    expect(commissionText(true)).toMatch(/liberação e aceite/);
    expect(commissionText(null)).not.toMatch(/desligada|ligada/);
  });
});

describe('proRows', () => {
  it('keeps the per-request limit and removes monthly quotas', () => {
    const text = rows(KNOWN);
    expect(text['Propostas']).toBe('Sem limite mensal. Cada pedido recebe até 3 propostas.');
    expect(text['Comissão sobre serviços e plantões']).toMatch(/cobrança está desativada/);
    expect(text['Clientes próprios e escalas internas']).toMatch(/sem comissão/);
  });

  it('does not guess a limit or activation when settings are unavailable', () => {
    const text = rows(NO_FACTS);
    expect(text['Propostas']).not.toMatch(/\d/);
    expect(text['Comissão sobre serviços e plantões']).toMatch(/Confira a disponibilidade/);
    expect(rows(KNOWN, true)['Comissão sobre serviços e plantões']).toBe(PENDING);
  });
});

describe('nothingRead', () => {
  it('is true only when every value is null', () => {
    expect(nothingRead(NO_FACTS)).toBe(true);
    expect(nothingRead({ ...NO_FACTS, commissionEnabled: false })).toBe(false);
    expect(nothingRead({ ...NO_FACTS, proposalLimit: 3 })).toBe(false);
  });
});
