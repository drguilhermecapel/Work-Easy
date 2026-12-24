import { online as copy } from '../../copy/corrida/online';
import { useDriverPresence } from './useDriverPresence';

/** During an offer or a ride (plan DM-04): keeps the position of the phone going and says when it stopped. */
export default function DriverPresenceKeeper({ userId, onChange }: { userId: string; onChange: () => void }) {
  const { presence: { status, notice, problem }, native } = useDriverPresence(userId, onChange);
  if (!native) return null;
  const text = status === 'reconnecting' ? copy.reconectando
    : status === 'online' ? notice && copy.avisos[notice]
    : status === 'offline' && problem && copy.problemas[problem];
  return <p role="status" className={text ? 'rounded-xl bg-amber-50 p-3 text-amber-950' : 'sr-only'}>{text}</p>;
}
