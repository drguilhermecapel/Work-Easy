// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { callerAddress, publicLimitKey } from '../../supabase/functions/_shared/public-limit.ts';

const call = (headers: Record<string, string>) => new Request('https://workeasy.test/ride-estimate', { headers });

describe('the address behind the limit of visitors', () => {
  it('does not change with an x-forwarded-for made up by the caller', async () => {
    const key = (forged: string) => publicLimitKey(call({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': `${forged}, 203.0.113.7` }), 'salt', '2030-01-01');
    expect(await key('198.51.100.1')).toBe(await key('198.51.100.2'));
  });

  it('falls back to the forwarded address, and gives no key without one', async () => {
    expect(callerAddress(call({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(await publicLimitKey(call({}), 'salt', '2030-01-01')).toBeNull();
  });
});
