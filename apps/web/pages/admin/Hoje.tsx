import { Link } from 'react-router-dom';
import ValidityNotice from '../../components/admin/ValidityNotice';
import TodayList from '../../components/admin/TodayList';
import ErrorAlert from '../../components/ErrorAlert';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { hoje as t } from '../../copy/admin/hoje';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { useRidesShown } from '../../lib/useRidesShown';
import { getAdminToday, type AdminToday, type TodayRequest } from '../../services/admin';

// Entry of the administration (plan LO-05): up to 8 counters, no chart, one tap per pending item, and the
// open requests that have waited more than 2 hours without a proposal (a list the admin did not have).

const hoursSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 3_600_000));

function StuckRequests({ rows }: { rows: TodayRequest[] }) {
  return <section aria-labelledby="pedidos-parados" className="space-y-2">
    <h2 id="pedidos-parados" tabIndex={-1} className="text-lg font-bold text-gray-900">{t.pedidosTitulo}</h2>
    <p className="text-base text-gray-600">{t.pedidosIntro}</p>
    {rows.length === 0 ? <p className="text-base text-gray-700">{t.semPedidos}</p>
      : <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {rows.map(row => <li key={row.id} className="flex min-h-12 flex-col justify-center px-4 py-3 text-base">
          <span className="font-semibold text-gray-900">{row.occupation_name} · {row.neighborhood}</span>
          <span className="text-gray-600">{t.idade(hoursSince(row.created_at))}{row.urgent && <strong className="ml-2 text-red-700">{t.urgente}</strong>}</span>
        </li>)}
      </ul>}
  </section>;
}

/** Money in the account that belongs to clients and to who worked (DD240): how much, and what is stopped in it. */
function HeldMoney({ held }: { held: AdminToday['held'] }) {
  const lines = (['to_refund', 'stuck', 'unanswered'] as const).filter(key => held[key] > 0);
  if (held.cents <= 0 && lines.length === 0) return null;
  return <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-900">
    {held.cents > 0 && <p>{t.retido(formatCents(held.cents))}</p>}
    {lines.map(key => <p key={key} className="font-semibold">{t.retidoLinhas[key](held[key])}</p>)}
    {lines.length > 0 && <Link to="/admin/pagamentos" className="inline-flex min-h-11 items-center font-semibold underline">{t.retidoVer}</Link>}
  </div>;
}

export default function Hoje() {
  const today = useAsync(getAdminToday, 'admin-today');
  const { shown: ridesShown } = useRidesShown();
  return <div className="max-w-2xl space-y-5">
    <header className="space-y-1">
      <h1 className="text-2xl font-bold text-gray-900">{t.titulo}</h1>
      <p className="text-base text-gray-600">{t.intro}</p>
    </header>
    <ValidityNotice />
    {today.loading && !today.data ? <Loading label={t.carregando} lines={4} />
      : today.error || !today.data ? <div className="space-y-3">
        <ErrorAlert error={today.error} />
        <Button type="button" variant="simple" onClick={today.reload}>{t.tentarDeNovo}</Button>
      </div>
      : <>
        <HeldMoney held={today.data.held} />
        <TodayList today={today.data} />
        <StuckRequests rows={today.data.requests} />
        {ridesShown && !today.data.rides_on && <p className="text-base text-gray-600">{t.corridasDesligadas}</p>}
      </>}
    <Link to="/admin/painel" className="inline-flex min-h-11 items-center text-base font-semibold text-primary underline">{t.verPainel}</Link>
  </div>;
}
