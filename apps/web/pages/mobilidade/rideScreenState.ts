import type { RideDashboard } from '../../services/rides';
import { activeStages } from './rideLabels';

/**
 * What the single ride screen shows (plan CP-01), decided only from what the server said.
 * - `visitante`: no account yet; the points can be chosen before signing in.
 * - `demo`: no backend; the local demonstration.
 * - `em_viagem`: a ride of the passenger is under way; the current screen follows it.
 * - `com_rede`: the WorkEasy network takes requests; the current request flow handles it until CP-04/CP-05.
 * - `outros_apps`: no WorkEasy network, but other ride apps are open to the passenger.
 * - `sem_rede`: nothing to request here yet.
 */
export type RideScreenState = 'visitante' | 'demo' | 'em_viagem' | 'com_rede' | 'outros_apps' | 'sem_rede';

export type RideScreenDashboard = Pick<RideDashboard, 'enabled' | 'quote_enabled' | 'external_direct' | 'rides'>;

export function rideScreenState(input: { guest: boolean; offlineDemo: boolean; userId: string; dashboard?: RideScreenDashboard | null }): RideScreenState | null {
  if (input.offlineDemo) return 'demo';
  if (input.guest) return 'visitante';
  const d = input.dashboard;
  if (!d) return null;
  const riding = (d.rides ?? []).some(ride => ride.passenger_id === input.userId &&
    ride.legs.some(leg => activeStages.includes(leg.status)));
  if (riding) return 'em_viagem';
  if (d.enabled && d.quote_enabled) return 'com_rede';
  if (d.external_direct === true) return 'outros_apps';
  return 'sem_rede';
}
