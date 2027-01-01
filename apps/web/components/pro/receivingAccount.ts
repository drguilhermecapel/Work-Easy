import type { PaymentAccountRow } from '../../services/proBilling';
import { accountState } from './earnings';

/** Where to say where the money goes: straight to the questions (pages/pro/Ganhos.tsx). */
export const RECEIVING = '/pro/ganhos#recebimento';

/** Pending registration never enables receipt. The server rechecks general approval before a new split. */
export const canReceive = (account: Pick<PaymentAccountRow, 'status'> | null): boolean => account?.status === 'active';

/** No account can be opened now (DD258): the client pays this person directly, and no screen asks for the data to receive. */
export const paidDirectly = (account: Pick<PaymentAccountRow, 'status'> | null | undefined): boolean => account?.status === 'closed';

/** The data went in and the approval did not come yet: it can arrive while a screen is open. */
export const inAnalysis = (account: PaymentAccountRow | null | undefined): boolean => accountState(account ?? null, Date.now()) === 'creating';
