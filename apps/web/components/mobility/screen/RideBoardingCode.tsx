import { caminho as t } from '../../../copy/corrida/caminho';
import { useBoardingCode } from './useBoardingCode';

/** The code the passenger tells the driver when getting in. It appears and renews by itself (plan CP-07). */
export default function RideBoardingCode({ leg }: { leg: string }) {
  const { pin, failure } = useBoardingCode(leg);
  return <div role="group" aria-label={t.codigo} className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-center">
    <p className="font-semibold">{t.codigo}</p>
    <div aria-live="polite">
      {pin ? <>
        <p className="journey-big" aria-hidden="true">{pin.slice(0, 3)} {pin.slice(3)}</p>
        <p className="sr-only">{pin.split('').join(' ')}</p>
      </> : <p>{failure === 'final' ? t.codigoRecusado : failure ? t.codigoEspera : t.codigoBuscando}</p>}
    </div>
    {pin && <p>{t.codigoUso}</p>}
  </div>;
}
