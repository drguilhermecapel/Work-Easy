import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { caminho as t } from '../../../copy/corrida/caminho';
import { coresDoCarro } from '../../../copy/corrida/cores';
import { currentMarket } from '../../../lib/market';
import { useBlobUrl } from '../../../lib/useBlobUrl';
import type { DriverIdentity } from '../../../services/driverDossier';
import { dossierPhotoBlob } from '../../../services/rideTrip';
import Avatar from '../../Avatar';

/** Opens by itself, once per file. Without the picture, `fallback` keeps its place. */
function Photo({ file, leg, alt, fallback = null }: { file: string; leg: string; alt: string; fallback?: React.ReactNode }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const url = useBlobUrl(blob);
  useEffect(() => {
    let active = true;
    dossierPhotoBlob(file, leg).then(picture => { if (active) setBlob(picture); }, () => undefined);
    return () => { active = false; };
  }, [file, leg]);
  return url ? <img src={url} alt={alt} onError={() => setBlob(null)} className="size-20 shrink-0 rounded-2xl object-cover" /> : <>{fallback}</>;
}

const average = (value: number) => new Intl.NumberFormat(currentMarket().locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);

/** Who comes and in which car, with nothing to open (plan CP-07), its colour and the average of the passengers (plan CP-08). */
export default function RideDriverCard({ leg, driver, riding = false }: { leg: string; driver: DriverIdentity; /** Already inside the car. */ riding?: boolean }) {
  const { name, model, plate, number, photos, color, rating } = driver;
  const paint = color ? coresDoCarro[color] : undefined;
  const initials = <Avatar name={name} className="size-20 shrink-0 text-2xl" />;
  return <section aria-label={t.motorista} className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
    <div className="flex items-center gap-3">
      {photos?.driver_photo ? <Photo key={photos.driver_photo} file={photos.driver_photo} leg={leg} alt={t.foto(name)} fallback={initials} /> : initials}
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-bold break-words">{name}</h3>
        <p>{typeof rating === 'number' ? <><Star size={16} aria-hidden="true" className="mr-1 inline fill-current align-[-2px]" />{t.nota(average(rating))}</> : t.novo}</p>
        <p>{model}{paint && <> · <strong>{paint}</strong></>}</p>
      </div>
      {photos?.vehicle_photo && <Photo key={photos.vehicle_photo} file={photos.vehicle_photo} leg={leg} alt={t.fotoCarro} />}
    </div>
    <p>{t.placa} <strong className="journey-big">{plate}</strong></p>
    {!riding && <p>{t.confira}</p>}
    <p className="text-sm text-gray-600">{t.registro} {number}</p>
  </section>;
}
