import { Card } from '../../components/admin/ui';
import ErrorAlert from '../../components/ErrorAlert';
import { simpleScope } from '../../components/ui/simpleScope';
import { uso as t } from '../../copy/admin/uso';
import { currentMarket } from '../../lib/market';
import { useAsync } from '../../lib/useAsync';
import { nearLimit, rideUsage, type RideLimit, type RideUsageDay } from '../../services/rideUsage';

// /admin/corridas/uso (plan DM-14): how near each limit is, what to do about it, and the numbers of each day.

const { locale } = currentMarket();
const number = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits });
const dayOf = (day: string) => day.split('-').reverse().join('/');
const FIELDS = Object.keys(t.campos) as (keyof typeof t.campos)[];

function Limit({ item }: { item: RideLimit }) {
  const { nome, agir } = t.itens[item.id];
  const near = nearLimit(item);
  const share = (item.used / item.ceiling).toLocaleString(locale, { style: 'percent', maximumFractionDigits: 0 });
  return <Card className="space-y-2">
    <h3 id={`uso-${item.id}`} className="text-base font-bold text-gray-900">{nome}</h3>
    <p className="text-base text-gray-700">{t.de(number(item.used), number(item.ceiling), share)}</p>
    <meter aria-labelledby={`uso-${item.id}`} className="h-3 w-full" min={0} max={item.ceiling} value={Math.min(item.used, item.ceiling)} />
    {near && <p className="rounded-xl bg-amber-50 p-3 text-base font-semibold text-amber-900">{t.perto} {agir}</p>}
  </Card>;
}

const valueOf = (day: RideUsageDay, field: keyof typeof t.campos) => {
  const value = day[field];
  if (value === null) return t.semMedida;
  return field === 'seen_p50_ms' || field === 'seen_p90_ms' ? t.segundos(number(value / 1000, 1)) : number(value);
};

function Day({ day }: { day: RideUsageDay }) {
  return <li><details className="rounded-xl border border-gray-200 bg-white px-4">
    <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-gray-900">{t.linha(dayOf(day.day), day.requests, day.rides_completed)}</summary>
    <dl className="space-y-2 pb-4 text-base text-gray-700">
      {FIELDS.map(field => <div key={field} className="flex justify-between gap-4"><dt>{t.campos[field]}</dt><dd className="font-semibold text-gray-900">{valueOf(day, field)}</dd></div>)}
    </dl>
  </details></li>;
}

export default function RideUsage() {
  const { data, error, loading } = useAsync(rideUsage, 'ride-usage');
  return <main className={`space-y-6 ${simpleScope}`}>
    <div className="space-y-2">
      <h1 className="text-2xl font-bold text-gray-900">{t.titulo}</h1>
      <p className="text-base text-gray-700">{t.intro}</p>
    </div>
    <ErrorAlert error={error} />
    {!data && loading && <p role="status">{t.carregando}</p>}
    {data && <>
      {data.environment !== 'live' && <p className="text-base text-gray-700">{t.ensaio}</p>}
      <section aria-labelledby="uso-limites" className="space-y-3">
        <h2 id="uso-limites" className="text-lg font-bold text-gray-900">{t.limites}</h2>
        {data.limits.map(item => <Limit key={item.id} item={item} />)}
        <p className="text-base text-gray-700">{t.semana}</p>
      </section>
      <section aria-labelledby="uso-dias" className="space-y-3">
        <h2 id="uso-dias" className="text-lg font-bold text-gray-900">{t.dias}</h2>
        {data.days.length ? <ul className="space-y-2">{data.days.map(day => <Day key={day.day} day={day} />)}</ul> : <p className="text-base text-gray-700">{t.semDias}</p>}
      </section>
    </>}
  </main>;
}
