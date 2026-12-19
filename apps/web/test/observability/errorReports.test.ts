import { describe, expect, it, vi } from 'vitest';
import { createErrorReporter, listenForUncaughtErrors, MAX_REPORTS, type ClientErrorReport, type SendReport } from '../../lib/errorReports';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const sender = () => vi.fn<SendReport>(async () => ({}));
const firstReport = (send: ReturnType<typeof sender>): ClientErrorReport => {
  const call = send.mock.calls[0];
  if (!call) throw new Error('nenhum relato enviado');
  return call[0];
};

describe('createErrorReporter', () => {
  it('keeps map viewport and ride draft parameters out of first-party reports', async () => {
    const send = sender();
    const report = createErrorReporter(send, { path: () => '/corridas?retomar=opaque-handle' });
    const error = new Error('Falha https://tiles.openfreemap.org/planet/version/14/6051/7569.pbf');
    error.stack = 'at %2Fcorridas%3Fretomar%3Dopaque-handle';
    report(error);
    await flush();
    const sent = firstReport(send);
    expect(sent.p_path).toBe('/corridas');
    expect(JSON.stringify(sent)).not.toMatch(/6051|7569|opaque-handle/);
  });

  it('sends the release, the bare path and the masked error', async () => {
    const send = sender();
    const report = createErrorReporter(send, { release: 'abc123', path: () => '/conta?token=segredo#topo' });
    const error = new TypeError('falhou para ana@exemplo.com, CPF 123.456.789-09');
    error.stack = 'TypeError: falhou\n    at https://workeasy.ia.br/assets/app.js?v=1:10:2';
    report(error, { componentStack: '\n    in Pagina' });
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    const sent = firstReport(send);
    expect(sent).toMatchObject({ p_release: 'abc123', p_path: '/conta', p_name: 'TypeError', p_message: 'falhou para [email], CPF [cpf]' });
    expect(sent.p_stack).toContain('at https://workeasy.ia.br/assets/app.js');
    expect(sent.p_stack).not.toContain('v=1');
    expect(sent.p_stack).toContain('in Pagina');
    expect(JSON.stringify(sent)).not.toMatch(/ana@exemplo|123\.456|segredo/);
  });

  it('sends each error once and at most MAX_REPORTS per page', async () => {
    const send = sender();
    const report = createErrorReporter(send, { path: () => '/' });
    report(new Error('igual'));
    report(new Error('igual'));
    for (let i = 0; i < MAX_REPORTS + 3; i += 1) report(new Error(`erro ${i}`));
    await flush();
    expect(send).toHaveBeenCalledTimes(MAX_REPORTS);
  });

  it('ignores opaque errors from other origins and survives a failed send', async () => {
    const send = vi.fn<SendReport>(async () => {
      throw new Error('rede');
    });
    const report = createErrorReporter(send, { path: () => '/' });
    report('Script error.');
    report(new Error('real'));
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('caps every field at the database limits', async () => {
    const send = sender();
    const report = createErrorReporter(send, { release: 'r'.repeat(80), path: () => `/${'a'.repeat(300)}` });
    const error = new Error('m'.repeat(900));
    error.stack = 's'.repeat(5000);
    report(error);
    await flush();
    const sent = firstReport(send);
    expect([sent.p_release.length, sent.p_path.length, sent.p_message.length, sent.p_stack.length]).toEqual([64, 200, 500, 4000]);
  });
});

describe('listenForUncaughtErrors', () => {
  it('reports uncaught errors and unhandled rejections', () => {
    const listeners: Record<string, (event: Event) => void> = {};
    const target = { addEventListener: (type: string, listener: (event: Event) => void) => { listeners[type] = listener; } };
    const report = vi.fn();
    listenForUncaughtErrors(report, target as unknown as Window);
    const boom = new Error('boom');
    listeners.error({ error: boom, message: 'boom' } as unknown as Event);
    listeners.unhandledrejection({ reason: 'rejeitada' } as unknown as Event);
    expect(report.mock.calls).toEqual([[boom], ['rejeitada']]);
  });
});
