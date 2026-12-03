// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { runAnthropicHomologation } from '../../scripts/homologate-anthropic.ts';

async function run(scenario: string, mode = '--live') {
  const mock = vi.fn(async (url: string, config: RequestInit) => {
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const request = JSON.parse(String(config.body));
    const isOrder = Boolean(request.output_config.format.schema.properties.occupation_slug);
    if (scenario === 'network') throw new Error('marcador-confidencial');
    if (scenario === 'http') return new Response('marcador-confidencial', {
      status: 429, headers: { 'request-id': 'req_fake_http' },
    });
    if (scenario === 'malformed') return Response.json(null);
    const content: Record<string, unknown> = isOrder
      ? { occupation_slug: 'pintor', summary: 'Preciso pintar duas paredes da sala.', urgent: false, clarification: 'material' }
      : {
        intro: 'Segue o orçamento.',
        sections: { scope: 'Pintura', materials: 'Tinta', exclusions: 'Outras áreas', conditions: 'A combinar', questions: [] },
        items: [{ description: 'Pintura de parede', quantity: 2, unit: 'm2', price_ref: 'p1' }],
      };
    if (!isOrder && scenario === 'invalid') content.sections = 'marcador-confidencial';
    const stopReason = scenario === 'refusal' ? 'refusal' : scenario === 'cutoff' ? 'max_tokens' : 'end_turn';
    return Response.json({
      model: 'claude-haiku-5-5', stop_reason: stopReason,
      content: [{ type: 'text', text: JSON.stringify(content) }],
      usage: { input_tokens: scenario === 'usage' ? 100_001 : 100, output_tokens: 10 },
    }, { headers: { 'request-id': isOrder ? 'req_fake_request' : 'req_fake_quote' } });
  });
  vi.stubGlobal('fetch', mock);
  const lines: string[] = [];
  const output = vi.spyOn(console, 'log').mockImplementation(line => { lines.push(String(line)); });
  let error = '';
  try {
    await runAnthropicHomologation([mode], {
      WORKEASY_HOMOLOG_ANTHROPIC_API_KEY: 'chave-ficticia-do-ensaio', WORKEASY_HOMOLOG_APPROVED_USD_MICROS: '22000',
    });
  } catch (caught) {
    error = String(caught);
  } finally {
    output.mockRestore();
    vi.unstubAllGlobals();
  }
  return { error, text: lines.join('\n') + error, rows: lines.map(line => JSON.parse(line)), requests: mock.mock.calls.length };
}

describe('Anthropic homologation report', () => {
  it('keeps the dry run free of vendor attempts', async () => {
    const result = await run('network', '--dry-run');
    expect(result.error).toBe('');
    expect(result.requests).toBe(0);
    expect(result.rows).toMatchObject([{ reserve_usd_micros: 22_000, calls: [{ name: 'request-assist' }, { name: 'quote-assist' }] }]);
  });

  it('records both successes only after checking the suggestions', async () => {
    const result = await run('success');
    expect(result.error).toBe('');
    expect(result.rows).toMatchObject([
      { feature: 'request-assist', outcome: 'ok', vendor_request_id: 'req_fake_request', estimated_usd_micros: 15 },
      { feature: 'quote-assist', outcome: 'ok', vendor_request_id: 'req_fake_quote', estimated_usd_micros: 15 },
      { execution: 'isolated-api', attempts: 2, checks: 2, attempts_with_valid_usage: 2, estimated_total_usd_micros: 30 },
    ]);
  });

  it('records a charged but invalid suggestion and keeps external content out of the report', async () => {
    const result = await run('invalid');
    expect(result.error).toContain('sugestão fora do contrato');
    expect(result.rows).toMatchObject([
      { feature: 'request-assist', outcome: 'ok' },
      { feature: 'quote-assist', outcome: 'invalid_output', input_tokens: 100, output_tokens: 10, estimated_usd_micros: 15 },
      { attempts: 2, checks: 1, attempts_with_valid_usage: 2, estimated_total_usd_micros: 30 },
    ]);
    expect(result.text).not.toContain('marcador-confidencial');
    expect(result.text).not.toContain('chave-ficticia-do-ensaio');
  });

  it.each([
    ['http', 'http_error', 429, 'req_fake_http', 0],
    ['network', 'transport_error', null, null, 0],
    ['malformed', 'invalid_response', 200, null, 0],
    ['refusal', 'refusal', 200, 'req_fake_request', 1],
    ['cutoff', 'incomplete', 200, 'req_fake_request', 1],
    ['usage', 'invalid_usage', 200, 'req_fake_request', 0],
  ])('records an unsuccessful attempt for %s', async (scenario, outcome, status, requestId, receipts) => {
    const result = await run(scenario);
    expect(result.error).not.toBe('');
    expect(result.requests).toBe(1);
    expect(result.rows).toMatchObject([
      { feature: 'request-assist', outcome, http_status: status, vendor_request_id: requestId },
      { attempts: 1, checks: 0, attempts_with_valid_usage: receipts },
    ]);
    expect(result.text).not.toContain('marcador-confidencial');
  });
});
