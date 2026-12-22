import { useCallback, useEffect, useState } from 'react';
import { toAppError, type AppError } from '../../../lib/errors';
import { trackStep } from '../../../lib/journey';
import { estimateRide, type EstimatePoint, type RideEstimate } from '../../../services/rideEstimate';

export interface EstimateState {
  data?: RideEstimate;
  error?: AppError;
  retry: () => void;
}
interface Settled {
  token: string;
  at: number;
  data?: RideEstimate;
  error?: AppError;
}

// Back on the screen after this long, the arrival shown is old: ask again.
const STALE_MS = 120_000;

/**
 * Asks for the estimate as soon as there are two points, without a tap (plan CP-04). Changing a point cancels the
 * request in flight and discards its answer. Null while there is nothing to ask.
 */
export function useRideEstimate(origin: EstimatePoint | null, destination: EstimatePoint | null, hasAccount: boolean): EstimateState | null {
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled>();
  const trip = origin && destination ? JSON.stringify([origin.lat, origin.lng, destination.lat, destination.lng]) : '';
  const token = trip && nonce + trip;
  useEffect(() => {
    if (!token) return;
    const [lat, lng, toLat, toLng] = JSON.parse(trip) as number[];
    const controller = new AbortController();
    trackStep('corrida', 'preco', 'start', { hasAccount, uiVersion: 'nova' });
    estimateRide({ lat, lng }, { lat: toLat, lng: toLng }, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (data.network && data.options.some(option => option.available)) trackStep('corrida', 'preco', 'done', { hasAccount, uiVersion: 'nova' });
      setSettled({ token, at: Date.now(), data });
    }, (error: unknown) => {
      if (!controller.signal.aborted) setSettled({ token, at: Date.now(), error: toAppError(error) });
    });
    return () => controller.abort();
  }, [token, trip, hasAccount]);
  const current = settled?.token === token ? settled : undefined;
  const at = current?.at;
  const retry = useCallback(() => setNonce(n => n + 1), []);
  useEffect(() => {
    if (!at) return;
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - at > STALE_MS) retry(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [at, retry]);
  return token ? { data: current?.data, error: current?.error, retry } : null;
}
