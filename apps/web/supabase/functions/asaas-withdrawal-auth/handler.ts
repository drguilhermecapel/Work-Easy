// asaas-withdrawal-auth (Asaas): before money leaves an account, Asaas asks here whether it may (DD232).
//
// Yes only to a transfer this platform opened: the reference Asaas gave when provider-payout or held-payouts sent it is stored in
// provider_payouts, the request is still open and the amount is the same. Everything else is refused, so a stolen
// key alone does not move money. The body is a claim; only what the database holds decides.
//
// Asaas asks about 5 seconds after the transfer and cancels it after 3 answers without a verdict. An answer without
// a verdict (503) is given when the request is open but its reference was not stored yet.

import type { BaseDeps } from '../_shared/handler-kit.ts';
import { HttpError, json, readJson, route, WEBHOOK_BODY_LIMIT } from '../_shared/http.ts';
import { isUuid, secretMatches } from '../_shared/secrets.ts';

export interface OpenPayout {
  id: string;
  amount_cents: number;
  provider_ref: string | null;
  /** The kept payment it releases (DD240), or null when the person asked for the balance of the own account. */
  payment_id: string | null;
  status: string;
}

export interface WithdrawalDeps extends BaseDeps {
  token?: string;
  store: {
    /**
     * platform_settings.provider_payout_enabled: turning it off also stops what people asked for and is on its way. The
     * release of a kept payment does not depend on a switch: the client already confirmed the job.
     */
    enabled(): Promise<boolean>;
    payout(id: string): Promise<OpenPayout | null>;
  };
}

type Verdict = { status: 'APPROVED' } | { status: 'REFUSED'; refuseReason: string };

const PREFIX = 'payout:';
const refused = (refuseReason: string): Verdict => ({ status: 'REFUSED', refuseReason });

async function judge(body: unknown, deps: WithdrawalDeps): Promise<Verdict> {
  const { type, transfer } = (body ?? {}) as { type?: unknown; transfer?: { id?: unknown; value?: unknown; externalReference?: unknown } };
  if (type !== 'TRANSFER' || !transfer) return refused('Operação não solicitada pelo WorkEasy');
  const { id, value, externalReference: reference } = transfer;
  const payoutId = typeof reference === 'string' && reference.startsWith(PREFIX) ? reference.slice(PREFIX.length) : '';
  if (typeof id !== 'string' || !id || !isUuid(payoutId)) return refused('Transferência não solicitada pelo WorkEasy');
  const payout = await deps.store.payout(payoutId);
  if (!payout?.payment_id && !(await deps.store.enabled())) return refused('Repasses desligados no WorkEasy');
  if (!payout || (payout.status !== 'requested' && payout.status !== 'sent')) return refused('Repasse não encontrado ou já encerrado');
  if (typeof value !== 'number' || Math.abs(value * 100 - payout.amount_cents) > 1e-6) return refused('Valor diferente do repasse pedido');
  if (payout.provider_ref === null) throw new HttpError(503, 'payout_not_recorded', 'Repasse ainda sem registro. Tente de novo.');
  return payout.provider_ref === id ? { status: 'APPROVED' } : refused('Transferência diferente da registrada');
}

export async function handler(req: Request, deps: WithdrawalDeps): Promise<Response> {
  let verdict: Verdict | undefined;
  const response = await route(req, { methods: ['POST'], onError: deps.logError }, async () => {
    if (!deps.token) throw new HttpError(503, 'withdrawal_auth_not_configured', 'ASAAS_WITHDRAWAL_TOKEN não configurado no servidor.');
    if (!secretMatches(req.headers.get('asaas-access-token'), deps.token)) throw new HttpError(401, 'invalid_token', 'Token inválido.');
    verdict = await judge(await readJson(req, WEBHOOK_BODY_LIMIT), deps);
    if (verdict.status === 'REFUSED') deps.logError(new Error(`asaas-withdrawal-auth refused: ${verdict.refuseReason}`));
    return { data: verdict };
  });
  // Asaas reads `status` at the top of the answer, without the envelope of the other functions
  return verdict ? json(200, verdict) : response;
}
