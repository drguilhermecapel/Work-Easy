// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { dsFields, reconcileDnssec } from '../../scripts/cloudflare-dnssec.mjs';

const account = 'a'.repeat(32);
const zoneId = 'b'.repeat(32);
const env = { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: 'test-token' };
const digest = 'c'.repeat(64);
const ok = (result: unknown) => Response.json({ success: true, result });
const zone = () => ok([{ id: zoneId, name: 'workeasy.ia.br', status: 'active', account: { id: account } }]);
const disabled = () => ok({ status: 'disabled' });
const pending = () => ok({ status: 'pending', key_tag: 2371, algorithm: '13', digest_type: '2', digest });
const doh = (answers: string[] = [], ad = false) => Response.json({
  Status: 0, AD: ad, Answer: answers.map(data => ({ name: 'workeasy.ia.br.', type: 43, data })),
});

describe('DNSSEC da zona workeasy.ia.br', () => {
  it('não chama a API sem conta e token', async () => {
    const request = vi.fn<typeof fetch>();
    await expect(reconcileDnssec({}, { request })).rejects.toThrow(/CLOUDFLARE_ACCOUNT_ID/);
    expect(request).not.toHaveBeenCalled();
  });

  it('em check só lê: com o DNSSEC desligado, nada é alterado', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(zone()).mockResolvedValueOnce(disabled()).mockResolvedValueOnce(doh());
    const result = await reconcileDnssec(env, { request });
    expect(result).toMatchObject({ mode: 'check', status: 'disabled', changed: false, ds: null });
    for (const [, init] of request.mock.calls) expect(init?.method ?? 'GET').toBe('GET');
  });

  it('em enable liga o DNSSEC uma vez e devolve o DS para o registro.br', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(zone()).mockResolvedValueOnce(disabled())
      .mockResolvedValueOnce(pending()).mockResolvedValueOnce(doh());
    const result = await reconcileDnssec(env, { enable: true, request });
    const patch = request.mock.calls[2];
    expect(patch[0]).toBe(`https://api.cloudflare.com/client/v4/zones/${zoneId}/dnssec`);
    expect(patch[1]).toMatchObject({ method: 'PATCH', body: JSON.stringify({ status: 'active' }), redirect: 'error' });
    expect(result).toMatchObject({
      changed: true, status: 'pending', parentMatches: false,
      ds: { keyTag: 2371, algorithm: 13, digestType: 2, digest: digest.toUpperCase() },
    });
    expect(result.next).toMatch(/registro\.br/);
  });

  it('não repete a ativação quando já está pendente', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(zone()).mockResolvedValueOnce(pending()).mockResolvedValueOnce(doh());
    const result = await reconcileDnssec(env, { enable: true, request });
    expect(result.changed).toBe(false);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('reconhece a cadeia completa quando o .br publica o mesmo DS', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(zone()).mockResolvedValueOnce(ok({ ...(await pending().json()).result, status: 'active' }))
      .mockResolvedValueOnce(doh([`2371 13 2 ${digest}`], true));
    const result = await reconcileDnssec(env, { request });
    expect(result).toMatchObject({ parentMatches: true, resolverValidated: true });
    expect(result.next).toMatch(/completa/);
  });

  it('avisa quando o .br publica um DS diferente', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(zone()).mockResolvedValueOnce(pending())
      .mockResolvedValueOnce(doh([`1111 13 2 ${'d'.repeat(64)}`]));
    const result = await reconcileDnssec(env, { request });
    expect(result.parentMatches).toBe(false);
    expect(result.next).toMatch(/diferente/);
  });

  it('explica o 403 sem expor o token', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(zone())
      .mockResolvedValueOnce(new Response('{}', { status: 403 }));
    await expect(reconcileDnssec(env, { request })).rejects.toThrow(/HTTP 403.*DNS: Edit/);
    await expect(reconcileDnssec(env, { request: vi.fn<typeof fetch>().mockRejectedValue(new Error('test-token')) }))
      .rejects.toThrow(/^Falha de rede durante a consulta da zona DNS\.$/);
  });

  it('recusa zona de outra conta e estado desconhecido', async () => {
    const other = ok([{ id: zoneId, name: 'workeasy.ia.br', status: 'active', account: { id: 'e'.repeat(32) } }]);
    await expect(reconcileDnssec(env, { request: vi.fn<typeof fetch>().mockResolvedValueOnce(other) }))
      .rejects.toThrow(/zona DNS ativa/);
    const weird = vi.fn<typeof fetch>().mockResolvedValueOnce(zone()).mockResolvedValueOnce(ok({ status: 'strange' }));
    await expect(reconcileDnssec(env, { enable: true, request: weird })).rejects.toThrow(/desconhecido/);
    expect(weird).toHaveBeenCalledTimes(2);
  });

  it('trata falha do resolvedor como erro, não como DS ausente', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(zone()).mockResolvedValueOnce(pending())
      .mockResolvedValueOnce(Response.json({ Status: 2, AD: false }));
    await expect(reconcileDnssec(env, { request })).rejects.toThrow(/código DNS 2/);
  });

  it('dsFields rejeita digest malformado', () => {
    expect(dsFields({ key_tag: 1, algorithm: 13, digest_type: 2, digest: 'xyz' })).toBeNull();
    expect(dsFields({ key_tag: 1, algorithm: 13, digest_type: 2, digest })?.record)
      .toBe(`workeasy.ia.br. 3600 IN DS 1 13 2 ${digest.toUpperCase()}`);
  });
});
