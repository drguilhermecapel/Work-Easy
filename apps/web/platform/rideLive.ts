// Plan DM-06: what a screen needs from the live channel of a ride, whoever carries it. To change the carrier, write
// another RideLiveTransport and name it in loadRideLiveTransport; the screens and the database rules stay as they are.

export interface RidePosition {
  lat: number;
  lng: number;
  at: string;
  heading?: number | null;
}

export type RideLiveEvent =
  | { kind: 'state'; status: string }
  | { kind: 'position'; status: string; position: RidePosition; eta: string | null; forecast: string | null };

export interface RideLiveHandlers {
  onEvent: (event: RideLiveEvent) => void;
  /** Whether messages are arriving; called again each time the connection drops or comes back. */
  onLive: (live: boolean) => void;
}

export interface RideLiveTransport {
  /** Joins the channel the server named. Returns the function that leaves it. */
  open: (topic: string, handlers: RideLiveHandlers) => () => void;
}

/** A message as it came from outside: anything that is not what the database sends is dropped. */
export function parseRideLiveEvent(event: unknown, payload: unknown): RideLiveEvent | null {
  const value = payload as Record<string, unknown> | null;
  if (typeof value !== 'object' || value === null || typeof value.status !== 'string') return null;
  if (event === 'state') return { kind: 'state', status: value.status };
  const { lat, lng, at, heading, eta, forecast } = value;
  if (event !== 'position' || typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180
    || typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
  return {
    kind: 'position',
    status: value.status,
    position: { lat, lng, at, ...(typeof heading === 'number' ? { heading } : {}) },
    eta: typeof eta === 'string' ? eta : null,
    forecast: typeof forecast === 'string' ? forecast : null,
  };
}

export const loadRideLiveTransport = (): Promise<RideLiveTransport> => import('../services/rideLiveSupabase').then(module => module.supabaseRideLive);
