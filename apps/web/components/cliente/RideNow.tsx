import { ArrowRight, CarFront } from 'lucide-react';
import { Link } from 'react-router-dom';
import { corridaAgora as t } from '../../copy/corrida/agora';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { rideScreenState, waitsForMe } from '../../pages/mobilidade/rideScreenState';
import { boardedLeg } from '../../services/rideSearch';
import { getRideDashboard } from '../../services/rides';
import { simpleButton, simpleSecondaryButton } from '../ui/classes';

/** On the Home, the ride that is going on, and the way back to the wheel for an approved driver (O35). */
export default function RideNow({ userId }: { userId: string }) {
  const { data, reload } = useAsync(getRideDashboard, `home-ride:${userId}`);
  const state = data ? rideScreenState({ guest: false, offlineDemo: false, userId, dashboard: data }) : null;
  const words = state === 'buscando' ? t.buscando : state === 'a_caminho' ? t.aCaminho : state === 'pagar' ? t.pagar : state === 'com_pedido' ? data?.quotes.some(quote => waitsForMe(quote)) ? t.preco : t.outraPessoa
    : state === 'em_viagem' ? boardedLeg(data?.rides, userId) ? t.viagem : t.outra : null;
  // A ride moves on by itself, and a read that failed is asked for again; without a ride nothing is read twice
  usePolling(reload, { enabled: !data || !!words, intervalMs: 20_000 });
  if (!data) return null;
  return <>
    {words && <section aria-labelledby="home-corrida" className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-3">
      <h2 id="home-corrida" className="text-lg font-bold text-gray-800">{t.titulo}</h2>
      <p className="text-base text-gray-700">{words}</p>
      <Link to="/corridas" className={`${simpleButton} no-underline`}>{state === 'pagar' ? t.irPagar : t.ver}<ArrowRight size={18} aria-hidden="true" /></Link>
    </section>}
    {data.driver?.status === 'approved' && <Link to="/motorista" className={simpleSecondaryButton}><CarFront size={20} aria-hidden="true" />{t.dirigir}</Link>}
  </>;
}
