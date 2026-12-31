import type { PaymentAccountRow } from '../../services/proBilling';

/** Where to say where the money goes: straight to the questions (pages/pro/Ganhos.tsx). */
export const RECEIVING = '/pro/ganhos#recebimento';

/** Pending registration never enables receipt. The server rechecks general approval before a new split. */
export const canReceive = (account: Pick<PaymentAccountRow, 'status'> | null): boolean => account?.status === 'active';
