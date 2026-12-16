import { type FleetAccount } from '../../../services/rideFleets';
import { Management } from './Management';
import { DriverMembership } from './DriverMembership';

/**
 * The working area of a fleet: vehicles, people and the month summary for who manages one the
 * operation has checked, or the membership card (with the driver's own cessions) for a driver.
 * What each role may do is decided again by the database on every call.
 */
export default function FleetPanel({
  account,
  userId,
  refresh,
  onLeft,
}: {
  account: FleetAccount;
  userId: string;
  refresh: () => void;
  /** The account leaves the list on the next read, so the page keeps the notice. */
  onLeft: (notice: string) => void;
}) {
  return account.role === 'fleet_driver' ? (
    <DriverMembership account={account} userId={userId} refresh={refresh} onLeft={onLeft} />
  ) : (
    <Management account={account} userId={userId} refresh={refresh} />
  );
}
