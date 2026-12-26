// provider-payout (prestador): the balance of the own receiving account, the Pix key it goes to, and the request to
// take it out (plan QT-12, DD226).
// How the money leaves without leaving twice is in _shared/payouts.ts. With the payments kept in the platform's account
// (DD240) there is no balance to take out: the person only says the Pix key, and the money goes by itself (held-payouts).

import { type BaseDeps, corsOf, DbError, validated } from '../_shared/handler-kit.ts';
import { errors, readJson, route } from '../_shared/http.ts';
import { orThrow, type PixKeyType, type RecipientWallet } from '../_shared/payment-provider/contract.ts';
import { type Payout, type PayoutRecorder, refreshPayout, sendPayout } from '../_shared/payouts.ts';
import { type ProviderApproval, requireApprovedProvider } from '../_shared/provider-approval.ts';
import { type Check, cpfCnpj, email, object, oneOf, optional, phoneBR, string, uuid } from '../_shared/validate.ts';

export interface PayoutContext {
  enabled: boolean;
  account: boolean;
  held_cents: number;
  key: { type: PixKeyType; mask: string; usable_at: string } | null;
  last: Payout | null;
  /** Payments kept in the platform's account, or null when this person has nothing to do with them. */
  automatic: {
    /** New payments are kept; false while only older ones are still there. */
    on: boolean;
    /** Paid, and the client did not confirm the job yet. */
    waiting_cents: number;
    /** Confirmed, and not in the person's bank yet. */
    released_cents: number;
    last: Payout | null;
  } | null;
}

export interface PayoutDeps extends BaseDeps {
  session(req: Request): Promise<{ user: { id: string }; getProvider(): Promise<(ProviderApproval & { id: string }) | null> } | null>;
  wallet(providerId: string): Promise<RecipientWallet | null>;
  store: PayoutRecorder & {
    context(providerId: string): Promise<PayoutContext>;
    saveKey(providerId: string, type: PixKeyType, key: string, mask: string): Promise<void>;
    start(providerId: string, requestId: string, balanceCents: number): Promise<Payout & { send: boolean; key?: string }>;
  };
}

const Body = object({
  action: oneOf(['summary', 'save_key', 'request'] as const),
  key_type: optional(oneOf(['cpf', 'cnpj', 'email', 'phone', 'random'] as const)),
  key: optional(string({ max: 254 })),
  request_id: optional(uuid()),
});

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

export function handler(req: Request, deps: PayoutDeps): Promise<Response> {
  return route(req, { methods: ['POST'], ...corsOf(deps), onError: deps.logError }, async () => {
    const session = await deps.session(req);
    if (!session) throw errors.unauthorized();
    const input = validated(Body, await readJson(req));
    const provider = await session.getProvider();
    if (!provider || provider.id !== session.user.id) throw errors.notAllowed();
    requireApprovedProvider(provider);
    const context = await deps.store.context(provider.id);
    const own = context.enabled && context.account;
    if (!own && (!context.automatic || input.action === 'request')) throw errors.notAllowed();

    if (input.action === 'save_key') {
      const parsed = input.key_type && input.key ? pixKey(input.key_type, input.key) : null;
      if (!parsed || !input.key_type) throw errors.invalidInput(['key: chave Pix inválida']);
      await deps.store.saveKey(provider.id, input.key_type, parsed.key, parsed.mask).catch(error => {
        throw ruleOf(error);
      });
    }

    if (!own) {
      const fresh = input.action === 'summary' ? context : await deps.store.context(provider.id);
      return { data: { available_cents: 0, held_cents: 0, ...keyAndAutomatic(fresh, deps.now()), last: null } };
    }

    const wallet = await deps.wallet(provider.id);
    if (!wallet) throw errors.paymentsNotConfigured();
    let last = context.last && (await refreshPayout(deps, wallet, context.last));

    if (input.action === 'request') {
      if (!input.request_id) throw errors.invalidInput(['request_id: identificador inválido']);
      const { cents } = orThrow(await wallet.balance());
      const { send, key, ...payout } = await deps.store.start(provider.id, input.request_id, cents).catch(error => {
        throw ruleOf(error);
      });
      last = payout;
      if (send && key) last = await sendPayout(deps, wallet, payout, key);
    }

    const [{ cents }, fresh] = await Promise.all([
      wallet.balance().then(outcome => orThrow(outcome)),
      input.action === 'summary' ? Promise.resolve(context) : deps.store.context(provider.id),
    ]);
    const held = Math.min(Math.max(fresh.held_cents, 0), Math.max(cents, 0));
    return { data: { available_cents: Math.max(cents, 0) - held, held_cents: held, ...keyAndAutomatic(fresh, deps.now()), last: last && publicView(last) } };
  });
}

/** The reference of the transfer stays on the server. */
function publicView({ provider_ref: _ref, ...payout }: Payout) {
  return payout;
}

function keyAndAutomatic({ key, automatic }: PayoutContext, now: Date) {
  return {
    key: key && { ...key, ready: Date.parse(key.usable_at) <= now.getTime() },
    automatic: automatic && { ...automatic, last: automatic.last && publicView(automatic.last) },
  };
}
