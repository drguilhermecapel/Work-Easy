import { expect, it, vi } from 'vitest';
import { captureError, initObservability } from '../../lib/observability';

it('sends a filtered error envelope through the SDK without session telemetry', async () => {
  const transport = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', transport);
  const sdk = await import('@sentry/react');
  try {
    await expect(initObservability({
      dsn: 'http://abcdef0123456789abcdef0123456789@127.0.0.1:55109/42',
      release: 'workeasy-local-smoke',
    })).resolves.toBe(true);
    sdk.addBreadcrumb({
      category: 'fetch',
      data: { url: 'https://tiles.openfreemap.org/planet/20261214_190122_pt/14/6051/7569.pbf', status_code: 503 },
    });
    captureError(new Error('Falha de ensaio com Bearer synthetic.jwt.token'), {
      'fixture@example.invalid': 'removed-key-marker',
      'X-Api-Key': 'removed-credential-marker',
      next: '%2Fcorridas%3Fretomar%3Dopaque-handle',
      retry: '2',
    });

    expect(await sdk.flush(4000)).toBe(true);
    const bodies = transport.mock.calls.map(([, options]) => String(options?.body));
    const errorEnvelope = bodies.find(body => body.includes('"type":"event"'));
    expect(errorEnvelope).toBeDefined();
    expect(errorEnvelope).toContain('workeasy-local-smoke');
    expect(errorEnvelope).toContain('Falha de ensaio com [credencial]');
    expect(errorEnvelope).toContain('"retry":"2"');
    expect(errorEnvelope).toContain('tiles.openfreemap.org/[mapa]');
    expect(bodies.join('\n')).not.toMatch(/opaque-handle|190122_pt|7569\.pbf/);
    expect(bodies.join('\n')).not.toMatch(/"type":"session"|synthetic\.jwt\.token|removed-key-marker|removed-credential-marker|fixture@example\.invalid/);
  } finally {
    await sdk.close(1000);
    vi.unstubAllGlobals();
  }
});
