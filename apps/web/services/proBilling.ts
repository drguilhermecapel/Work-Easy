import { loadPublicSettings } from '../config/features';
import { AppError } from '../lib/errors';
import { toE164BR } from '../lib/phone';
import type { Tables } from '../lib/database.types';
import { db, invokeFunction, unwrapMaybe } from './client';
import { guard } from './proErrors';
import { parseCpfCnpj } from './proFormat';

export type SubscriptionRow = Pick<Tables<'subscriptions'>, 'plan' | 'status' | 'current_period_end' | 'canceled_at'>;

/** Status values of provider_payment_accounts.status (free text, see docs/ARQUITETURA.md). */
export type PaymentAccountStatus = 'creating' | 'active' | 'key_not_stored' | 'key_not_returned' | string;

export interface PaymentAccountRow {
  status: PaymentAccountStatus | null;
  created_at: string | null;
}

/** Read only legacy renewals for cancellation. */
export const getMySubscription = (providerId: string): Promise<SubscriptionRow | null> =>
  guard(async () =>
    unwrapMaybe<SubscriptionRow>(
      await db().from('subscriptions').select('plan, status, current_period_end, canceled_at').eq('provider_id', providerId).maybeSingle(),
    ),
  );

/** Status of the receiving account; the identifiers and keys are never read by the app. `closed`: there is none, and none can be opened now (DD258). */
export const getMyPaymentAccount = (providerId: string): Promise<PaymentAccountRow | null> =>
  guard(async () => {
    const account = unwrapMaybe<PaymentAccountRow>(await db().from('provider_payment_accounts').select('status, created_at').eq('provider_id', providerId).maybeSingle());
    if (!account && !(await loadPublicSettings()).receivingAccountsEnabled) return { status: 'closed', created_at: null };
    if (account?.status !== 'pending_kyc') return account;
    try {
      // The home, the agenda, the earnings, the charges and the page of the job wait for this read: a slow Asaas must
      // not keep them closed. Without an answer in 5 seconds the account goes on waiting, and the next read asks again.
      const result = await invokeFunction<{ status: string }>('asaas-onboard', { action: 'refresh_approval' }, 5_000);
      if (result.status === 'active') return { ...account, status: 'active' };
    } catch {
      // A failed status lookup must never activate an account.
    }
    return account;
  });

/**
 * Whether the client can already pay this person in the app. With payments kept until the client confirms (DD240) it is
 * the Pix key; otherwise it is the receiving account. Same shape, so every screen asks the same question.
 */
export const getMyReceiving = async (providerId: string): Promise<PaymentAccountRow | null> => {
  if (!(await loadPublicSettings()).escrowEnabled) return getMyPaymentAccount(providerId);
  const key = await guard(async () => unwrapMaybe<{ saved_at: string | null }>(await db().rpc('my_receiving_key')));
  return key?.saved_at ? { status: 'active', created_at: key.saved_at } : null;
};

export interface CancelResult {
  status: 'canceled';
  plan: string;
  /** Until when the Pro stays (the paid period); null when it ends now. */
  pro_until: string | null;
}

export const cancelPro = (): Promise<CancelResult> =>
  guard(async () => invokeFunction<CancelResult>('subscriptions-manage', { action: 'cancel' }));

export interface VerificationSteps {
  links: string[];
  support: boolean;
  wait?: boolean;
}

export const getVerificationSteps = () =>
  guard(() => invokeFunction<VerificationSteps>('asaas-onboard', { action: 'documents' }, 5_000));

export interface ReceivingAccountInput {
  name: string;
  email: string;
  cpfCnpj: string;
  /** "YYYY-MM-DD", for a CPF. */
  birthDate?: string;
  /** For a CNPJ. */
  companyType?: 'MEI' | 'LIMITED' | 'INDIVIDUAL' | 'ASSOCIATION';
  mobilePhone: string;
  incomeCents: number;
  address: string;
  addressNumber: string;
  complement?: string;
  province: string;
  postalCode: string;
}

export interface OnboardResult {
  status: string;
  own_charges_enabled: boolean;
  message?: string;
}

/** Creates the provider's receiving account at Asaas with the tax data (asaas-onboard). */
export const activateReceiving = (input: ReceivingAccountInput): Promise<OnboardResult> =>
  guard(async () => {
    const cpfCnpj = parseCpfCnpj(input.cpfCnpj);
    if (!cpfCnpj) throw new AppError('cpf_cnpj_required', { message: 'Informe um CPF ou CNPJ válido.' });
    const phone = toE164BR(input.mobilePhone);
    if (!phone) throw new AppError('invalid_phone');
    const isPerson = cpfCnpj.length === 11;
    if (isPerson && !input.birthDate) throw new AppError('invalid_input', { message: 'Informe a data de nascimento.' });
    if (!isPerson && !input.companyType) throw new AppError('invalid_input', { message: 'Informe o tipo da empresa.' });
    if (!Number.isSafeInteger(input.incomeCents) || input.incomeCents <= 0) {
      throw new AppError('invalid_input', { message: 'Informe a renda ou o faturamento mensal.' });
    }
    const postalCode = input.postalCode.replace(/\D/g, '');
    if (postalCode.length !== 8) throw new AppError('invalid_input', { message: 'Informe o CEP com 8 dígitos.' });
    const body: Record<string, unknown> = {
      name: input.name.trim(),
      email: input.email.trim(),
      cpf_cnpj: cpfCnpj,
      mobile_phone: phone,
      income_value_cents: input.incomeCents,
      address: input.address.trim(),
      address_number: input.addressNumber.trim(),
      province: input.province.trim(),
      postal_code: postalCode,
    };
    if (isPerson) body.birth_date = input.birthDate;
    else body.company_type = input.companyType;
    if (input.complement?.trim()) body.complement = input.complement.trim();
    return invokeFunction<OnboardResult>('asaas-onboard', body);
  });

