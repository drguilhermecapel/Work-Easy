// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Plan FD-13: a function reaches the payment provider through _shared/payment-provider. The files below spoke
// to Asaas before that and move when they are touched. These lists only shrink: a new file does not enter,
// and one that stopped importing the client leaves.

const FUNCTIONS = join(dirname(fileURLToPath(import.meta.url)), '../../supabase/functions');

/** Import _shared/asaas-client.ts directly, the adapter aside. */
const CLIENT = [
  '_runtime/ride-invoice.ts', '_runtime/ride-live.ts', '_runtime/ride-order.ts', '_runtime/ride-sandbox.ts',
  '_runtime/ride-wallet.ts', '_runtime/supabase.ts', '_shared/config.ts', '_shared/handler-kit.ts',
  '_shared/push.ts', '_shared/ride-order-adjustments.ts', '_shared/ride-psp.ts', '_shared/void-payments.ts',
  '_shared/web-push.ts', 'account-delete/handler.ts', 'asaas-onboard/handler.ts', 'asaas-webhook/handler.ts',
  'asaas-webhooks-sync/handler.ts', 'charges-create/handler.ts', 'notify-dispatch/handler.ts',
  'payments-void/handler.ts', 'subscriptions-manage/handler.ts',
];
/** Take a ready client from _runtime/supabase.ts: the same direct path, without the import. */
const RUNTIME = [
  'account-delete/index.ts', 'asaas-onboard/index.ts', 'asaas-webhook/index.ts', 'asaas-webhooks-sync/index.ts',
  'charges-create/index.ts', 'payments-void/index.ts', 'subscriptions-manage/index.ts',
];

const ADAPTER = '_shared/payment-provider/asaas.ts';

const sources = (readdirSync(FUNCTIONS, { recursive: true, encoding: 'utf8' }))
  .map(file => file.replaceAll('\\', '/'))
  .filter(file => file.endsWith('.ts') && !file.startsWith('_test/'))
  .map(file => ({ file, text: readFileSync(join(FUNCTIONS, file), 'utf8') }));

const matching = (pattern: RegExp) => sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file).sort();

describe('acesso direto ao Asaas só diminui', () => {
  it('only the adapter and the files that already did it import the client', () => {
    const found = matching(/(?:from|import\()\s*['"][^'"]*\/asaas-client\.ts['"]/);
    expect(found).toContain(ADAPTER);
    expect(found.filter(file => file !== ADAPTER)).toEqual([...CLIENT].sort());
  });

  it('nor does a new function take the ready client from the runtime', () => {
    expect(matching(/import\s*\{[^}]*\b(?:asaasClient|subaccountAsaas)\b[^}]*\}\s*from/)).toEqual([...RUNTIME].sort());
  });

  it('payments-create names neither the client nor its messages', () => {
    for (const { file, text } of sources.filter(source => source.file.startsWith('payments-create/'))) {
      expect(text, file).not.toMatch(/AsaasClient|AsaasError|callAsaas|billingType/);
    }
  });
});
