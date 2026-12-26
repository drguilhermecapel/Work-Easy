import {
  type ChargeInput, type ChargeState, type Failure, type PaymentCapabilities, type PaymentProvider, unsupported,
} from './contract.ts';

// A provider that keeps its charges in memory, for tests without network. It is never a stand-in in a
// deployed environment: its code starts with "sim-" and no market names it (selector.ts).

const ALL: PaymentCapabilities = {
  pix: true, card: true, boleto: true, split: true, custody: false, recipients: true, payouts: true, nativeIdempotency: true,
};

export type Operation =
  | 'createPayer' | 'estimateNet' | 'createCharge' | 'chargeState' | 'settledCharge' | 'findCharges' | 'pixCode' | 'cancelCharge' | 'refundCharge'
  | 'createRecipient' | 'payout';

export interface SimulatedCharge {
  ref: string;
  input: ChargeInput;
  state: ChargeState;
}

export interface SimulatedProvider extends PaymentProvider {
  charges: SimulatedCharge[];
  /** Every operation asked, in order. */
  asked: Operation[];
  /** The payer paid, in the bank's application. */
  pay(ref: string): void;
  /**
   * The next time this operation is asked, it fails. `lost`: it happens and the answer never arrives
   * (the outcome is unknown); `cut`: it does not happen, and the outcome is unknown just the same.
   */
  failNext(operation: Operation, how: 'refused' | 'lost' | 'cut'): void;
}

export function simulatedPaymentProvider(
  name: string,
  options: { feeCents?: number; capabilities?: Partial<PaymentCapabilities> } = {},
): SimulatedProvider {
  const code = 'sim-' + name;
  const capabilities = { ...ALL, ...options.capabilities };
  const fee = options.feeCents ?? 0;
  const charges: SimulatedCharge[] = [];
  const asked: Operation[] = [];
  const planned = new Map<Operation, 'refused' | 'lost' | 'cut'>();
  /** What each key already did. */
  const done = new Map<string, unknown>();

  const refused = (reason: 'state' | 'not_found' | 'request'): Failure => {
    const error = new Error(`${code} refused: ${reason}`);
    return { status: 'refused', reason, error, cause: error };
  };
  const unknown = (): Failure => {
    const error = new Error(`${code} did not answer`);
    return { status: 'unknown', error, cause: error };
  };

  function run<T>(operation: Operation, act: () => T | Failure, key?: string): Promise<T | Failure> {
    asked.push(operation);
    const plan = planned.get(operation);
    planned.delete(operation);
    if (plan === 'refused') return Promise.resolve(refused('request'));
    if (plan === 'cut') return Promise.resolve(unknown());
    const id = key === undefined ? null : `${operation}:${key}`;
    if (id !== null && !key?.trim()) return Promise.resolve(refused('request'));
    let result: T | Failure;
    if (id !== null && done.has(id)) {
      result = done.get(id) as T;
    } else {
      result = act();
      if (id !== null) done.set(id, result);
    }
    return Promise.resolve(plan === 'lost' ? unknown() : result);
  }
  const find = (ref: string) => charges.find(charge => charge.ref === ref);
  let counter = 0;
  const next = (prefix: string) => `${prefix}_${++counter}`;

  return {
    code,
    capabilities,
    charges,
    asked,
    pay(ref) {
      const charge = find(ref);
      if (charge) charge.state = 'paid';
    },
    failNext: (operation, how) => void planned.set(operation, how),
    createPayer: input => run('createPayer', () => ({ status: 'created' as const, ref: next('payer') }), input.idempotencyKey),
    estimateNet: ({ amountCents }) =>
      run('estimateNet', () => ({ status: 'estimated' as const, grossCents: amountCents, netCents: amountCents - fee })),
    createCharge: input =>
      run('createCharge', () => {
        const ref = next('charge');
        charges.push({ ref, input, state: 'pending' });
        return {
          status: 'created' as const,
          charge: {
            ref, grossCents: input.amountCents, netCents: input.amountCents - fee,
            invoiceUrl: `https://${code}.invalid/${ref}`, raw: { id: ref },
          },
        };
      }, input.idempotencyKey),
    chargeState: ref => run('chargeState', () => ({ status: 'known' as const, state: find(ref)?.state ?? 'gone' })),
    settledCharge: ref =>
      run('settledCharge', () => {
        const charge = find(ref);
        return {
          status: 'known' as const, received: charge?.state === 'paid', refundedCents: 0,
          grossCents: charge?.input.amountCents ?? null, netCents: charge ? charge.input.amountCents - fee : null,
        };
      }),
    findCharges: reference =>
      run('findCharges', () => ({
        status: 'found' as const,
        charges: charges.filter(({ input }) => input.reference === reference).map(({ ref, state }) => ({ ref, state })),
      })),
    pixCode: ref =>
      run('pixCode', () =>
        find(ref) ? { status: 'ready' as const, payload: `pix:${ref}`, imageBase64: 'c2lt' } : refused('not_found')),
    cancelCharge: ref =>
      run('cancelCharge', () => {
        const charge = find(ref);
        if (!charge || charge.state === 'gone') return refused('not_found');
        if (charge.state !== 'pending') return refused('state');
        charge.state = 'gone';
        return { status: 'canceled' as const };
      }),
    refundCharge: (ref, input) =>
      run('refundCharge', () => {
        const charge = find(ref);
        if (!charge) return refused('not_found');
        if (charge.state !== 'paid') return refused('state');
        charge.state = 'refunded';
        return { status: 'refunded' as const };
      }, input.idempotencyKey),
    createRecipient: input =>
      capabilities.recipients
        ? run('createRecipient', () => ({ status: 'created' as const, ref: next('recipient') }), input.idempotencyKey)
        : Promise.resolve(unsupported(code, 'createRecipient')),
    payout: input =>
      capabilities.payouts
        ? run('payout', () => ({ status: 'paid' as const, ref: next('payout') }), input.idempotencyKey)
        : Promise.resolve(unsupported(code, 'payout')),
  };
}
