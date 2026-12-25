import type { PaymentAccountRow } from '../../services/proBilling';

/** Where to say where the money goes: straight to the questions (pages/pro/Ganhos.tsx). */
export const RECEIVING = '/pro/ganhos#recebimento';

/**
 * Whether the client can already pay this person in the app. Every state but the one still being created has the
 * wallet that payments-create asks for, even when our own key was not kept. One rule for the home, the agenda and the
 * page of the job, so that the three say the same thing.
 */
export const canReceive = (account: Pick<PaymentAccountRow, 'status'> | null): boolean => account !== null && account.status !== 'creating';
