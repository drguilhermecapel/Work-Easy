import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { hoje as t } from '../../copy/admin/hoje';
import type { AdminToday, TodayCounter } from '../../services/admin';

// The counters of "Hoje" (plan LO-05): one line per pending kind, the number first, one tap to the list
// that resolves it. Lines at zero are not shown, so an empty day reads as "nada pendente".

const order: TodayCounter[] = [
  'providers_to_review', 'occupations_to_approve', 'requests_without_proposal', 'payments_to_review',
  'open_disputes', 'open_reports', 'ride_proposals', 'waitlist',
];

export default function TodayList({ today }: { today: AdminToday }) {
  const lines = order.filter(key => today.counts[key] > 0);
  if (!lines.length) return <p role="status" className="rounded-xl border border-gray-200 bg-white p-4 text-base text-gray-700">{t.tudoEmDia}</p>;
  return <ul aria-label={t.pendencias} className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
    {lines.map(key => {
      const { rotulo, para } = t.contadores[key];
      const extra = key === 'waitlist' && today.waitlist_top ? t.maisPedida(today.waitlist_top.neighborhood, today.waitlist_top.entries) : null;
      const body = <>
        <span className="min-w-12 text-2xl font-bold tabular-nums text-gray-900">{today.counts[key]}</span>{' '}
        <span className="flex-1 text-base text-gray-800">{rotulo}{extra && <span className="block text-gray-600">{extra}</span>}</span>
        <ChevronRight size={20} aria-hidden="true" className="text-gray-400" />
      </>;
      const className = 'flex min-h-12 items-center gap-3 px-4 py-3 hover:bg-gray-50';
      return <li key={key}>{para.startsWith('#')
        ? <a href={para} className={className}>{body}</a>
        : <Link to={para} className={className}>{body}</Link>}</li>;
    })}
  </ul>;
}
