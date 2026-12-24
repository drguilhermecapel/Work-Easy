import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import { simpleSecondaryButton } from '../../ui/classes';
import { aviseMe as t } from '../../../copy/corrida/tela';
import { toAppError } from '../../../lib/errors';
import { locate } from '../../../platform/geolocation';
import { cancelNotifyMe, notifyMe } from '../../../services/rideInterest';

type Step = 'idle' | 'busy' | 'saved' | 'again' | 'cancelled';

/**
 * "Avise-me quando chegar" (plan CP-03). Asks for the position only on the tap, keeps only the region
 * (2 decimal places) and needs an account; a visitor is sent to sign in and comes back here.
 */
export default function RideNotifyMe({ guest, primary = false }: { guest: boolean; primary?: boolean }) {
  const location = useLocation();
  const [step, setStep] = useState<Step>('idle');
  const [problem, setProblem] = useState('');
  const [failure, setFailure] = useState<unknown>(null);
  const variant = primary ? 'simple' : 'simpleSecondary';

  const ask = async () => {
    setStep('busy');
    setProblem('');
    setFailure(null);
    const place = await locate({ enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    if (!place.coords) {
      setStep('idle');
      setProblem(t.semPosicao);
      return;
    }
    try {
      const saved = await notifyMe(place.coords);
      setStep(saved.created ? 'saved' : 'again');
    } catch (error) {
      setStep('idle');
      if (toAppError(error).code === 'rate_limited') setProblem(t.limite);
      else setFailure(error);
    }
  };
  const cancel = async () => {
    setFailure(null);
    try {
      await cancelNotifyMe();
      setStep('cancelled');
    } catch (error) {
      setFailure(error);
    }
  };

  return <section aria-labelledby="corrida-avise-me" className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
    <h2 id="corrida-avise-me" className="flex items-center gap-2 text-xl font-bold text-gray-800">
      <BellRing aria-hidden="true" size={22} className="text-primary" />{t.titulo}
    </h2>
    <p className="text-base text-gray-700">{t.texto}</p>
    {guest ? <Link className={simpleSecondaryButton} to={'/entrar?next=' + encodeURIComponent(location.pathname + location.search)}>{t.entrar}</Link>
      : step === 'saved' || step === 'again' ? <>
        <p role="status" className="text-base font-semibold text-gray-800">{step === 'saved' ? t.pronto : t.jaEstava}</p>
        <Button type="button" variant="simpleSecondary" onClick={() => void cancel()}>{t.cancelar}</Button>
      </> : <>
        {step === 'cancelled' && <p role="status" className="text-base text-gray-700">{t.cancelado}</p>}
        <p className="text-base text-gray-600">{t.posicao}</p>
        <Button type="button" variant={variant} disabled={step === 'busy'} onClick={() => void ask()}>
          {step === 'busy' ? t.buscando : t.acao}
        </Button>
      </>}
    {problem && <p role="alert" className="text-base text-red-700">{problem}</p>}
    <ErrorAlert error={failure} />
  </section>;
}
