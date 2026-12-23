import { lazy, Suspense } from 'react';
import Button from '../../components/ui/Button';
import { ganhos } from '../../copy/corrida/ganhos';
import { motorista } from '../../copy/corrida/motorista';
import { formatCents } from '../../lib/money';
import type { RideLeg } from '../../services/rides';

const TodaySoFar = lazy(() => import('./Earnings').then(m => ({ default: m.TodaySoFar })));

const t = motorista.resumo;

/** State "resumo": the value of the ride at once, and the sum of the day as soon as it is read. */
export default function TripSummary({ leg, online, onClose, onEarnings }: { leg: RideLeg; online: boolean; onClose: () => void; onEarnings: () => void }) {
  return <>
    {leg.driver_cents != null && <p>{t.voceRecebe} <strong className="block text-3xl">{formatCents(leg.driver_cents)}</strong></p>}
    <p>{leg.origin} → {leg.destination}</p>
    <Suspense fallback={null}><TodaySoFar leg={leg.id} /></Suspense>
    <Button variant="simple" onClick={onClose}>{online ? t.continuar : t.concluir}</Button>
    <Button variant="simpleSecondary" onClick={onEarnings}>{ganhos.ver}</Button>
  </>;
}
