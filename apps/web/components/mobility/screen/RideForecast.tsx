import { useNow } from '../../../lib/useNow';

/** Minutes until the car gets there. `skew` corrects the clock of this device with the one of the server. */
export default function RideForecast({ at, skew, text }: { at: string; skew: number; text: (minutes: number) => string }) {
  const now = useNow(10_000) + skew;
  return <>{text(Math.max(1, Math.ceil((Date.parse(at) - now) / 60_000)))}</>;
}
