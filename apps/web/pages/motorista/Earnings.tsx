import ErrorAlert from '../../components/ErrorAlert';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { ganhos as t } from '../../copy/corrida/ganhos';
import { currentMarket } from '../../lib/market';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { driverStatement } from '../../services/driverEconomics';
import type { RideLeg } from '../../services/rides';
import { summarize, type EarningsRide } from './weekSummary';

const hour = (at: string) => {
  const { locale, timeZone } = currentMarket();
  return new Date(at).toLocaleTimeString(locale, { timeZone, hour: '2-digit', minute: '2-digit' });
};

const weekBefore = (day: string) => new Date(Date.parse(day) - 7 * 86_400_000).toISOString().slice(0, 10);
const { timeZone: ZONE } = currentMarket();

const Total = ({ label, cents, hint, strong = false }: { label: string; cents: number; hint?: string; strong?: boolean }) => <div>
  <dt className="font-semibold">{label}</dt>
  <dd><strong className={strong ? 'block text-3xl' : 'block text-xl'}>{formatCents(cents)}</strong>{hint && <span>{hint}</span>}</dd>
</div>;

function Ride({ ride, leg }: { ride: EarningsRide; leg?: RideLeg }) {
  return <li className="flex items-start justify-between gap-3 border-t border-gray-200 py-3">
    <p className="min-w-0 break-words"><span className="block font-semibold">{hour(ride.at)} · {t[ride.kind]}</span>{leg && `${leg.origin} → ${leg.destination}`}</p>
    <p className="shrink-0 text-right"><strong className="block">{ride.cents === null ? t.valorDepois : formatCents(ride.cents)}</strong>{t.situacao[ride.state]}</p>
  </li>;
}

/** Plan DM-10: today, the week and what is still to receive, read from the same statement as the full one. */
export default function Earnings({ legs, onBack }: { legs: RideLeg[]; onBack: () => void }) {
  const day = todayInSaoPaulo();
  const { data, error, loading, reload } = useAsync(async () => {
    const [week, before] = await Promise.all([driverStatement(day, true), driverStatement(weekBefore(day), true)]);
    return summarize(week, before.entries, ZONE);
  }, day);
  return <>
    <ErrorAlert error={error} />
    {!data && (error ? <Button variant="simpleSecondary" disabled={loading} onClick={reload}>{t.tentar}</Button> : <Loading label={t.carregando} lines={3} />)}
    {data && <>
      <dl className="space-y-4">
        <Total label={t.hoje} cents={data.today} strong />
        <Total label={t.semana} cents={data.week} hint={t.desdeSegunda} strong />
        {data.toReceive < 0 ? <Total label={t.aDevolver} cents={-data.toReceive} hint={t.aDevolverDica} />
          : <Total label={t.aReceber} cents={data.toReceive} hint={t.aReceberDica} />}
        {(data.review.cents > 0 || data.review.unknown > 0) && <div className="rounded-xl bg-amber-50 p-3 text-amber-950">
          <dt className="font-semibold">{t.emApuracao}</dt>
          <dd>
            {data.review.cents > 0 && <strong className="block text-xl">{formatCents(data.review.cents)}</strong>}
            {data.review.unknown > 0 && <strong className="block">{t.semValor(data.review.unknown)}</strong>}
            {t.emApuracaoDica}
          </dd>
        </div>}
      </dl>
      <section aria-labelledby="corridas-de-hoje">
        <h2 id="corridas-de-hoje" className="mb-2 text-xl font-bold">{t.corridas}</h2>
        {data.rides.length === 0 ? <p>{t.vazio}</p>
          : <ul>{data.rides.map(ride => <Ride key={ride.leg} ride={ride} leg={legs.find(leg => leg.id === ride.leg)} />)}</ul>}
      </section>
    </>}
    <Button variant="simpleSecondary" onClick={onBack}>{t.voltar}</Button>
  </>;
}

/** Under the value of the ride that just ended. A help, not an answer: without the statement, nothing shows. */
export function TodaySoFar({ leg }: { leg: string }) {
  const { data } = useAsync(async () => summarize(await driverStatement(todayInSaoPaulo(), true), [], ZONE), leg);
  return data && data.finished > 0 ? <p role="status">{t.resumoHoje(formatCents(data.today), data.finished)}</p> : null;
}
