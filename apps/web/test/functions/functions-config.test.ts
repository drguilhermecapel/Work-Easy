// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const config = readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8');

/** The `[functions.<name>]` table of supabase/config.toml, without the following tables. */
function functionBlock(name: string): string | undefined {
  return config.split(/\n(?=\[)/).find(block => block.startsWith(`[functions.${name}]`));
}

describe('supabase/config.toml: verify_jwt', () => {
  // These functions receive calls without a user JWT (Asaas webhook, cron). They keep their own
  // authentication in code: asaas-access-token in asaas-webhook, x-cron-secret in the scheduled ones; ride-estimate
  // also answers visitors, under the switch and the daily limit of the database.
  for (const name of ['asaas-webhook', 'asaas-withdrawal-auth', 'notify-dispatch', 'background-check-purge', 'held-payouts', 'ride-alerts', 'ride-sandbox-webhook', 'ride-live-webhook', 'ride-estimate']) {
    it(`${name} disables the gateway JWT check`, () => {
      const block = functionBlock(name);
      expect(block, `[functions.${name}] is missing`).toBeDefined();
      expect(block).toMatch(/^verify_jwt\s*=\s*false\s*$/m);
    });
  }

  it('user-facing functions keep the gateway JWT check', () => {
    for (const name of ['charges-create', 'subscriptions-manage', 'asaas-onboard', 'provider-payout', 'account-export', 'payments-create', 'provider-document-upload', 'asaas-webhooks-sync', 'ride-sandbox-checkout', 'ride-live-checkout']) {
      expect(functionBlock(name) ?? '').not.toMatch(/verify_jwt\s*=\s*false/);
    }
  });
});
