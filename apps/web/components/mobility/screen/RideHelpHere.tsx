import { useRef, useState } from 'react';
import { Phone } from 'lucide-react';
import { ajuda as t } from '../../../copy/corrida/ajuda';
import { clockTime } from '../../../lib/market';
import { useAsync } from '../../../lib/useAsync';
import { openRideHelp } from '../../../services/rideAftercare';
import { getSupportContact, type HelpReason } from '../../../services/rideSupport';
import { formatDateTime } from '../../cliente/format';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import Chips from '../../ui/Chips';
import { simpleSecondaryButton } from '../../ui/classes';

const REASONS = Object.entries(t.motivos).map(([value, label]) => ({ value, label }));

/** Asking the team for help without leaving the ride (O35): what it is about, one button, and what was asked before. */
export default function RideHelpHere({ leg }: { leg: string }) {
  const contact = useAsync(() => getSupportContact(leg), leg);
  const [reason, setReason] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [protocol, setProtocol] = useState('');
  const [error, setError] = useState<unknown>(null);
  const running = useRef(false);
  const send = async () => {
    if (running.current) return;
    if (!reason) return setMissing(true);
    running.current = true;
    setBusy(true);
    setError(null);
    setProtocol('');
    try {
      setProtocol(await openRideHelp(leg, reason as HelpReason));
      contact.reload();
    } catch (problem) {
      setError(problem);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const { data } = contact;
  const team = data?.address && data.channel ? { href: (data.channel === 'email' ? 'mailto:' : 'tel:') + data.address, address: data.address } : null;
  return <section aria-label={t.titulo} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
    <h3 className="text-lg font-semibold">{t.titulo}</h3>
    <Chips legend={t.sobre} options={REASONS} value={reason} error={missing && !reason ? t.escolha : null} onChange={setReason} />
    <Button type="button" variant="simple" disabled={busy} onClick={() => void send()}>{busy ? t.enviando : t.pedir}</Button>
    {protocol && <p role="status">{t.pedido(protocol)}</p>}
    <ErrorAlert error={error ?? contact.error} />
    {data?.environment === 'simulation' ? <p>{t.ensaio}</p> : data && <>
      <p>{data.on_duty ? data.until ? t.atendendoAte(clockTime(data.until)) : t.atendendo : t.semPlantao}</p>
      {team && <a className={simpleSecondaryButton} href={team.href}>{data.channel === 'phone' && <Phone size={20} aria-hidden="true" />} {team.address}</a>}
    </>}
    {!!data?.requests.length && <div className="space-y-1">
      <h4 className="font-semibold">{t.anteriores}</h4>
      <ul className="space-y-1">{data.requests.map(item => <li key={item.protocol} className="break-words">
        {t.motivos[item.reason as HelpReason] ?? t.motivos.other}, {formatDateTime(item.created_at)}: <strong>{item.resolved_at ? t.resolvido : t.aberto}</strong> ({item.protocol})
      </li>)}</ul>
    </div>}
  </section>;
}
