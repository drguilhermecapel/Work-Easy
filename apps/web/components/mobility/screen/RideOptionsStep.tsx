import type { ReactNode } from 'react';
import { CarFront } from 'lucide-react';
import { preco as t } from '../../../copy/corrida/tela';
import { formatMoney } from '../../../lib/money';
import Button from '../../ui/Button';
import { RideOptionCard } from '../RideOptionCard';
import type { EstimateState } from './useRideEstimate';

interface Props {
  estimate: EstimateState;
  guest: boolean;
  /** Goes on with the ride: to the request, or to signing in for a visitor. */
  onContinue: (option?: string) => void;
  /** Shown under "no drivers here". */
  notifyMe?: ReactNode;
}

const minutes = (value: number) => t.minutos(Math.max(1, value));

/**
 * State "opções" of the ride screen (plan CP-04): the price, the arrival and the length of the ride, without a tap.
 * The server sends every option of the market; the first one available is shown, and the others wait for the
 * launch of more than one kind of ride.
 */
export default function RideOptionsStep({ estimate, guest, onContinue, notifyMe }: Props) {
  const { data, error, retry } = estimate;
  if (error) {
    const signIn = guest && (error.code === 'rate_limited' || error.code === 'not_authenticated');
    return <div className="space-y-3">
      <p role="alert">{signIn ? t.entreParaVer : error.code === 'route_unavailable' ? t.semCaminho : error.code === 'rate_limited' ? t.limite : t.falhou}</p>
      {signIn ? <Button type="button" variant="simple" className="w-full" onClick={() => onContinue()}>{t.entrar}</Button>
        : error.code !== 'rate_limited' && <Button type="button" variant="simpleSecondary" onClick={retry}>{t.tentarDeNovo}</Button>}
    </div>;
  }
  if (!data) return <p role="status">{t.calculando}</p>;
  if (!data.network) return <div className="space-y-3">
    <p role="status">{t.semMotoristasAqui}</p>
    {notifyMe}
  </div>;
  const option = data.options.find(o => o.available);
  if (!option) return <div className="space-y-3">
    <p role="status">{t.ninguemLivre}</p>
    <Button type="button" variant="simpleSecondary" onClick={retry}>{t.tentarDeNovo}</Button>
  </div>;
  return <div className="space-y-3">
    <div role="status">
      <RideOptionCard title={option.label} icon={<CarFront size={24} />} priceText={formatMoney(option.fare_cents, data.currency)} priceNote={t.fechado}
        details={[
          ...(option.approach_minutes === null ? [] : [{ label: t.chegaEm, value: minutes(option.approach_minutes) }]),
          { label: t.viagem, value: minutes(option.duration_minutes ?? data.route.minutes) },
        ]} />
    </div>
    <Button type="button" variant="simple" className="w-full" onClick={() => onContinue(option.code)}>{guest ? t.entrar : t.pedir(option.label)}</Button>
    {!guest && <p>{t.confirmaDepois}</p>}
  </div>;
}
