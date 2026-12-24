import type { RideDashboard, RideLeg } from '../../services/rides';

export type DriveState = 'cadastro' | 'offline' | 'online' | 'oferta' | 'a_caminho' | 'no_local' | 'em_viagem' | 'resumo';
export type Offer = RideDashboard['offers'][number];

export interface DriveView {
  state: DriveState;
  leg?: RideLeg;
  offer?: Offer;
  /** Accepted rides whose time has not come. */
  later: RideLeg[];
}

interface Input {
  dashboard: RideDashboard;
  userId: string;
  /** Of this moment, so that an offer that ended leaves the screen. */
  now: number;
  /** Today in the market, as the validity of the registration is written. */
  today: string;
  /** The driver already said "cheguei". */
  arrived?: boolean;
  /** The last ride followed here, until its summary is closed. */
  followed?: string;
}

/** An accepted ride takes the screen this long before its time, as the server allows the way to the pickup. */
const EARLY_MS = 30 * 60_000;
const at = (leg: RideLeg) => leg.pickup_at ? Date.parse(leg.pickup_at) : 0;

export const driverLegs = (dashboard: RideDashboard, userId: string): RideLeg[] =>
  dashboard.rides.flatMap(ride => ride.legs.filter(leg => leg.driver_id === userId));

/** The ride that needs the driver now: who is in the car first, then the way to a pickup, then the next accepted one. */
export const currentLeg = (dashboard: RideDashboard, userId: string, now: number): RideLeg | undefined => {
  const legs = driverLegs(dashboard, userId);
  return legs.find(leg => leg.status === 'boarded') ?? legs.find(leg => leg.status === 'arriving')
    ?? legs.filter(leg => leg.status === 'accepted' && at(leg) <= now + EARLY_MS).sort((a, b) => at(a) - at(b))[0];
};

/** The driver's panel turned into one state of the screen (plan DM-04). A ride under way always comes before anything else. */
export const driveView = ({ dashboard, userId, now, today, arrived = false, followed }: Input): DriveView => {
  const legs = driverLegs(dashboard, userId);
  const leg = currentLeg(dashboard, userId, now);
  const later = legs.filter(item => item.status === 'accepted' && item.id !== leg?.id).sort((a, b) => at(a) - at(b));
  if (leg) return { state: leg.status === 'boarded' ? 'em_viagem' : leg.status === 'arriving' && arrived ? 'no_local' : 'a_caminho', leg, later };

  const { driver } = dashboard;
  const valid = driver?.status === 'approved' && driver.valid_until != null && driver.valid_until >= today;
  if (valid && driver.online && dashboard.dispatch_enabled) {
    const offer = dashboard.offers.filter(item => !item.expires_at || Date.parse(item.expires_at) > now)
      .sort((a, b) => (a.expires_at ?? '~').localeCompare(b.expires_at ?? '~'))[0];
    if (offer) return { state: 'oferta', offer, later };
  }
  const ended = legs.find(item => item.id === followed && item.status === 'completed');
  if (ended) return { state: 'resumo', leg: ended, later };
  if (!valid) return { state: 'cadastro', later };
  return { state: driver.online ? 'online' : 'offline', later };
};
