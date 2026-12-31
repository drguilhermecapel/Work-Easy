import { describe, expect, it } from 'vitest';
import { AsaasClient } from '../../supabase/functions/_shared/asaas-client.ts';

describe('Asaas general approval', () => {
  const client = (body: string, status = 200) => new AsaasClient({
    apiKey: 'test-root',
    baseUrl: 'https://example.invalid/v3',
    async fetch(url, init) {
      expect(url).toBe('https://example.invalid/v3/myAccount/status');
      expect(init?.method).toBe('GET');
      expect(new Headers(init?.headers).get('access_token')).toBe('test-sub');
      if (!status) throw new Error('offline');
      return new Response(body, { status });
    },
  }).withApiKey('test-sub');

  it('requires explicit general approval with the subaccount key', async () => {
    expect(await client('{"general":"APPROVED"}').generalApproval()).toBe(true);
    for (const body of ['{"general":"PENDING"}', '{"general":"REJECTED"}', '{"general":"approved"}', '{"documentation":"APPROVED"}']) {
      expect(await client(body).generalApproval()).toBe(false);
    }
  });

  it('fails closed on invalid payloads, denied access, downtime and network errors', async () => {
    for (const status of [200, 403, 503, 0]) await expect(client('bad', status).generalApproval()).rejects.toThrow();
    await expect(client('null').generalApproval()).rejects.toThrow();
  });
});
