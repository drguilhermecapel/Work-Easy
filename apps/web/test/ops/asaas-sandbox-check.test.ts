// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { runAsaasSandboxCheck } from '../../scripts/check-asaas-sandbox.ts';

const KEY = { ASAAS_SANDBOX_API_KEY: 'chave-de-teste' };

/** An Asaas Sandbox in memory; `quirk` makes it answer in a way the code does not expect. */
function sandbox(quirk?: 'no-has-more' | 'ignores-filter' | 'refuses-delete') {
  const charges: Array<Record<string, unknown> & { id: string; status: string; deleted: boolean }> = [];
  const hosts = new Set<string>();
  const fetch = async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    hosts.add(url.host);
    const at = `${init.method} ${url.pathname.replace('/v3', '')}`;
    const body = init.body ? JSON.parse(init.body as string) : null;
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
    if (at === 'GET /accounts') return json({ data: [], hasMore: false });
    if (at === 'POST /accounts') return json({ id: 'acc', walletId: 'wal_2', apiKey: 'x' });
    if (at === 'POST /customers') return json({ id: 'cus_1' });
    if (at === 'POST /payments') {
      const charge = { ...body, id: `pay_${charges.length + 1}`, status: 'PENDING', deleted: false, invoiceUrl: 'https://i' };
      charges.push(charge);
      return json(charge);
    }
    if (at === 'GET /payments') {
      const data = charges.filter(charge => !charge.deleted
        && (quirk === 'ignores-filter' || charge.externalReference === url.searchParams.get('externalReference')));
      return json(quirk === 'no-has-more' ? { data } : { data, hasMore: false });
    }
    const charge = charges.find(({ id }) => url.pathname.includes(id));
    if (!charge) return json({ errors: [{ code: 'not_found', description: at }] }, 404);
    if (at.endsWith('/pixQrCode')) return json({ encodedImage: 'i', payload: 'pix' });
    if (at.endsWith('/confirm')) charge.status = 'RECEIVED';
    if (init.method === 'DELETE') {
      if (quirk === 'refuses-delete') return json({ errors: [{ code: 'x', description: 'não' }] }, 500);
      charge.deleted = true;
    }
    return json(charge);
  };
  return { fetch, charges, hosts };
}

const check = async (quirk?: Parameters<typeof sandbox>[0]) => {
  const fake = sandbox(quirk);
  const lines: string[] = [];
  const ok = await runAsaasSandboxCheck(KEY, { fetch: fake.fetch, log: line => void lines.push(line) });
  return { ...fake, ok, lines };
};

describe('roteiro do Asaas Sandbox', () => {
  it('passes every item, cleans up and only talks to the Sandbox', async () => {
    const { ok, lines, charges, hosts } = await check();
    expect(lines.filter(line => !line.startsWith('OK'))).toEqual(['Os 6 itens passaram.']);
    expect(ok).toBe(true);
    expect([...hosts]).toEqual(['api-sandbox.asaas.com']);
    expect(charges.filter(({ status, deleted }) => status === 'PENDING' && !deleted)).toEqual([]);
    expect(lines.join()).not.toContain(KEY.ASAAS_SANDBOX_API_KEY);
  });

  it('fails, instead of passing in silence, when the real answers differ from what the code expects', async () => {
    for (const quirk of ['no-has-more', 'ignores-filter', 'refuses-delete'] as const) {
      const { ok, lines } = await check(quirk);
      expect(ok, quirk).toBe(false);
      expect(lines.some(line => line.startsWith('FALHOU')), quirk).toBe(true);
    }
  });

  it('refuses to start without a key or with the key of the real account', async () => {
    await expect(runAsaasSandboxCheck({})).rejects.toThrow('ASAAS_SANDBOX_API_KEY');
    await expect(runAsaasSandboxCheck({ ASAAS_SANDBOX_API_KEY: '$aact_prod_x' })).rejects.toThrow('conta real');
  });
});
