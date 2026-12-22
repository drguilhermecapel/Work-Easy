import { lazy, Suspense, useId, useState } from 'react';
import { MapPin } from 'lucide-react';
import { mapa as t } from '../../copy/corrida/mapa';
import Button from '../ui/Button';

const RideCityMap = lazy(() => import('./RideCityMap'));

interface Props {
  label: string;
  points: { lat: number; lng: number; label?: string }[];
  route?: [number, number][];
}

/** The map of a trip, drawn only after a tap: the map server learns the IP and the area seen (content/legal/privacidade.md). */
export default function RideMapOnDemand({ label, points, route }: Props) {
  const [open, setOpen] = useState(false);
  const note = useId();
  return <div className="relative grid h-64 w-full place-items-center overflow-hidden rounded-xl border border-slate-300 bg-slate-100">
    {open ? <Suspense fallback={<p role="status">{t.carregando}</p>}>
      <RideCityMap label={label} points={points} route={route} />
    </Suspense> : <div className="space-y-2 p-4 text-center">
      <p className="font-semibold">{label}</p>
      <Button type="button" variant="simpleSecondary" aria-describedby={note} onClick={() => setOpen(true)}>
        <MapPin size={20} aria-hidden="true" /> {t.ver}
      </Button>
      <p id={note} className="text-sm">{t.aviso}</p>
    </div>}
  </div>;
}
