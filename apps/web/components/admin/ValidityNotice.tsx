import { Link } from 'react-router-dom';
import { validade as t } from '../../copy/admin/hoje';
import { useAsync } from '../../lib/useAsync';
import { getSwitchboard, nearTheEnd } from '../../services/admin';
import { formatDate } from './format';

/** Top of "Hoje" and "Painel" (plan FD-12): what ends in 30 days or less. A failed read only hides it; the e-mail still goes out. */
export default function ValidityNotice() {
  const board = useAsync(getSwitchboard, 'admin-switchboard');
  const near = nearTheEnd(board.data?.validities ?? []);
  if (!near.length) return null;
  return <section aria-labelledby="validade-perto" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-900">
    <h2 id="validade-perto" className="font-bold">{t.aviso}</h2>
    <ul>{near.map(v => <li key={v.item}>{v.label}: {v.days_left < 0 ? t.acabou(-v.days_left) : `${t.faltam(v.days_left)} (${formatDate(v.due_at)})`}</li>)}</ul>
    <Link to="/admin/ligado#validades" className="inline-flex min-h-11 items-center font-semibold underline">{t.ver}</Link>
  </section>;
}
