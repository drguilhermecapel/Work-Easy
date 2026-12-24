// provider-payout (prestador): the balance of the own receiving account, the Pix key it goes to, and the request to
// take it out (plan QT-12, DD226).
//
// Asaas takes no idempotency key and its first answer is not a confirmation. So the request is opened in the database
// before the money moves, only who opened it sends the transfer, and it never sends twice: an answer that did not come
// is looked up by the reference, and the request is given up only when the whole list was read without it.

import { type BaseDeps, corsOf, DbError, validated } from '../_shared/handler-kit.ts';
import { errors, readJson, route } from '../_shared/http.ts';
import { type Failure, orThrow, type PixKeyType, type RecipientWallet, type TransferView } from '../_shared/payment-provider/contract.ts';
import { type ProviderApproval, requireApprovedProvider } from '../_shared/provider-approval.ts';
import { type Check, cpfCnpj, email, object, oneOf, optional, phoneBR, string, uuid } from '../_shared/validate.ts';

export interface Payout {
  id: string;
  amount_cents: number;
  fee_cents: number | null;
  key_type: PixKeyType;
  key_mask: string;
  provider_ref: string | null;
  status: 'requested' | 'sent' | 'paid' | 'failed';
  failure_reason: 'key' | 'refused' | 'returned' | 'not_sent' | null;
  created_at: string;
  finished_at: string | null;
}

export interface PayoutContext {
  enabled: boolean;
  account: boolean;
  held_cents: number;
  key: { type: PixKeyType; mask: string; usable_at: string } | null;
  last: Payout | null;
}

export interface PayoutDeps extends BaseDeps {
  session(req: Request): Promise<{ user: { id: string }; getProvider(): Promise<(ProviderApproval & { id: string }) | null> } | null>;
  wallet(providerId: string): Promise<RecipientWallet | null>;
  store: {
    context(providerId: string): Promise<PayoutContext>;
    saveKey(providerId: string, type: PixKeyType, key: string, mask: string): Promise<void>;
    start(providerId: string, requestId: string, balanceCents: number): Promise<Payout & { send: boolean; key?: string }>;
    record(id: string, status: 'sent' | 'paid' | 'failed', ref: string | null, feeCents: number | null, reason: Payout['failure_reason']): Promise<Payout>;
  };
}

const Body = object({
  action: oneOf(['summary', 'save_key', 'request'] as const),
  key_type: optional(oneOf(['cpf', 'cnpj', 'email', 'phone', 'random'] as const)),
  key: optional(string({ max: 254 })),
  request_id: optional(uuid()),
});

/** Longer than any call that may still be running: before this, a transfer that is not listed may still appear. */
export const GIVE_UP_MS = 15 * 60_000;

export const payoutReference = (id: string) => `payout:${id}`;

const KEY_CHECK: Record<PixKeyType, Check<string>> = { cpf: cpfCnpj(), cnpj: cpfCnpj(), email: email(), phone: phoneBR(), random: uuid() };
const KEY_DIGITS: Partial<Record<PixKeyType, number>> = { cpf: 11, cnpj: 14 };

/** The key as the bank wants it, and what may be shown of it. Null when it does not fit the type. */
export function pixKey(type: PixKeyType, raw: string): { key: string; mask: string } | null {
  const checked = KEY_CHECK[type](raw, 'key');
  if (!checked.ok) return null;
  const value = checked.value;
  if (KEY_DIGITS[type] && value.length !== KEY_DIGITS[type]) return null;
  if (type === 'cpf') return { key: value, mask: `***.${value.slice(3, 6)}.${value.slice(6, 9)}-**` };
  if (type === 'cnpj') return { key: value, mask: `**.***.${value.slice(5, 8)}/${value.slice(8, 12)}-**` };
  if (type === 'phone') {
    // The bank takes DDD + 9 digits, without the 55
    const local = value.slice(2);
    return local.length === 11 ? { key: local, mask: `(${local.slice(0, 2)}) *****-${local.slice(7)}` } : null;
  }
  if (type === 'email') {
    const at = value.lastIndexOf('@');
    return { key: value, mask: `${value[0]}***${value.slice(at)}` };
  }
  return { key: value, mask: `${value.slice(0, 4)}…${value.slice(-4)}` };
}

function ruleOf(error: unknown): unknown {
  if (!(error instanceof DbError)) return error;
  const code = error.message.trim();
  if (code === 'payout_key_missing') return errors.conflict('payout_key_missing', 'Informe a sua chave Pix antes de receber.');
  if (code === 'payout_key_wait') return errors.conflict('payout_key_wait', 'A chave Pix foi trocada há menos de um dia. Tente de novo amanhã.');
  if (code === 'payout_nothing') return errors.conflict('payout_nothing', 'Ainda não há valor livre para receber.');
  return code === 'not_allowed' ? errors.notAllowed() : error;
}

const isFailure = (outcome: { status: string }): outcome is Failure => outcome.status === 'refused' || outcome.status === 'unknown';

const follow = (deps: PayoutDeps, id: string, seen: TransferView): Promise<Payout> =>
  deps.store.record(id, seen.status === 'in_progress' ? 'sent' : seen.status, seen.ref, seen.feeCents, seen.status === 'failed' ? 'returned' : null);

/** Brings an open request up to date. A doubt leaves it as it is: it is asked again on the next visit. */
async function refresh(deps: PayoutDeps, wallet: RecipientWallet, payout: Payout): Promise<Payout> {
  if (payout.status !== 'requested' && payout.status !== 'sent') return payout;
  const reference = payoutReference(payout.id);
  if (payout.provider_ref) {
    const seen = await wallet.transferState(payout.provider_ref, reference);
    if (!isFailure(seen)) return await follow(deps, payout.id, seen);
    deps.logError(seen.cause);
    return payout;
  }
  const found = await wallet.findTransfer(reference);
  if (isFailure(found)) {
    deps.logError(found.cause);
    return payout;
  }
  if (found.status !== 'missing') return await follow(deps, payout.id, found);
  if (deps.now().getTime() - Date.parse(payout.created_at) < GIVE_UP_MS) return payout;
  return await deps.store.record(payout.id, 'failed', null, null, 'not_sent');
}

export function handler(req: Request, deps: PayoutDeps): Promise<Response> {
  return route(req, { methods: ['POST'], ...corsOf(deps), onError: deps.logError }, async () => {
    const session = await deps.session(req);
    if (!session) throw errors.unauthorized();
    const input = validated(Body, await readJson(req));
    const provider = await session.getProvider();
    if (!provider || provider.id !== session.user.id) throw errors.notAllowed();
    requireApprovedProvider(provider);
    const context = await deps.store.context(provider.id);
    if (!context.enabled || !context.account) throw errors.notAllowed();

    if (input.action === 'save_key') {
      const parsed = input.key_type && input.key ? pixKey(input.key_type, input.key) : null;
      if (!parsed || !input.key_type) throw errors.invalidInput(['key: chave Pix inválida']);
      await deps.store.saveKey(provider.id, input.key_type, parsed.key, parsed.mask).catch(error => {
        throw ruleOf(error);
      });
    }

    const wallet = await deps.wallet(provider.id);
    if (!wallet) throw errors.paymentsNotConfigured();
    let last = context.last && (await refresh(deps, wallet, context.last));

    if (input.action === 'request') {
      if (!input.request_id) throw errors.invalidInput(['request_id: identificador inválido']);
      const { cents } = orThrow(await wallet.balance());
      const { send, key, ...payout } = await deps.store.start(provider.id, input.request_id, cents).catch(error => {
        throw ruleOf(error);
      });
      last = payout;
      if (send && key) {
        const outcome = await wallet.transfer({
          amountCents: payout.amount_cents, keyType: payout.key_type, key, reference: payoutReference(payout.id),
        });
        if (!isFailure(outcome)) last = await follow(deps, payout.id, outcome);
        else {
          // Without an answer the money may be on its way: the request stays open and is looked up later
          deps.logError(outcome.cause);
          if (outcome.status === 'refused') {
            last = await deps.store.record(payout.id, 'failed', null, null, outcome.reason === 'destination' ? 'key' : 'refused');
          }
        }
      }
    }

    const [{ cents }, fresh] = await Promise.all([
      wallet.balance().then(outcome => orThrow(outcome)),
      input.action === 'summary' ? Promise.resolve(context) : deps.store.context(provider.id),
    ]);
    const held = Math.min(Math.max(fresh.held_cents, 0), Math.max(cents, 0));
    return { data: { available_cents: Math.max(cents, 0) - held, held_cents: held, key: fresh.key && { ...fresh.key, ready: Date.parse(fresh.key.usable_at) <= deps.now().getTime() }, last: last && publicView(last) } };
  });
}

/** The reference of the transfer stays on the server. */
function publicView({ provider_ref: _ref, ...payout }: Payout) {
  return payout;
}
