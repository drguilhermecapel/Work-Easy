import { db, unwrap, unwrapMaybe } from './client';

// Who wants to drive while the rides are closed (plan QT-13, 20261222350001). The contact is the one of the account.

export interface DriverWaitlistEntry { uf: string; city: string; has_vehicle: boolean }
export interface DriverWaitlistState { open: boolean; entry: DriverWaitlistEntry | null }

/** For a visitor: only whether it takes names. */
export const driverWaitlistOpen = async () => unwrap<boolean>(await db().rpc('driver_waitlist_open'));
export const myDriverWaitlist = async () => unwrap<DriverWaitlistState>(await db().rpc('my_driver_waitlist'));
export const joinDriverWaitlist = async ({ uf, city, has_vehicle }: DriverWaitlistEntry): Promise<void> => {
  unwrapMaybe<unknown>(await db().rpc('join_driver_waitlist', { p_uf: uf, p_city: city, p_has_vehicle: has_vehicle }));
};
export const leaveDriverWaitlist = async (): Promise<void> => {
  unwrapMaybe<unknown>(await db().rpc('leave_driver_waitlist'));
};

export interface DriverWaitlistRow { uf: string; city_name: string; waiting: number; with_vehicle: number }
/** For the administration: people per city, never who. */
export const driverWaitlistSummary = async () => unwrap<DriverWaitlistRow[]>(await db().rpc('admin_driver_waitlist_summary'));
