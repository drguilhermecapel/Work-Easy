import type { PaymentAccountRow } from '../../services/proBilling';
import { accountState } from './earnings';

/** Where to say where the money goes: straight to the questions (pages/pro/Ganhos.tsx). */
export const RECEIVING = '/pro/ganhos#recebimento';

/** Pending registration never enables receipt. The server rechecks general approval before a new split. */
export const canReceive = (account: Pick<PaymentAccountRow, 'status'> | null): boolean => account?.status === 'active';

/** The data went in and the approval did not come yet: it can arrive while a screen is open. */
export const inAnalysis = (account: PaymentAccountRow | null | undefined): boolean => accountState(account ?? null, Date.now()) === 'creating';
