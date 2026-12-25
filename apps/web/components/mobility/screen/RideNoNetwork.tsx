import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import { simpleButton } from '../../ui/classes';
import LinkButton from '../../ui/LinkButton';
import { aviseMe, tela as t } from '../../../copy/corrida/tela';
import { errorMessage } from '../../../lib/errors';
import { useAsync } from '../../../lib/useAsync';
import { cancelNotifyMe, notifyMeStatus } from '../../../services/rideInterest';

/** For who asked to be told when the rides arrive, while that was offered: nobody sends that notice, but each one can still leave. */
function StopNotice() {
  const asked = useAsync(notifyMeStatus, 'avise-me');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const done = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (left) done.current?.focus(); }, [left]);
  if (left) return <p ref={done} tabIndex={-1} role="status" className="text-base text-gray-700 focus:outline-hidden">{aviseMe.cancelado}</p>;
  if (!asked.data?.length) return null;
  const leave = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await cancelNotifyMe();
      setLeft(true);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };
  return <>
    {failure !== null && <p role="alert" className="text-base text-red-700">{errorMessage(failure)}</p>}
    <LinkButton className="text-base" disabled={busy} onClick={() => void leave()}>{aviseMe.cancelar}</LinkButton>
  </>;
}

/**
 * The WorkEasy network takes no rides yet (plan CP-01, DD235): said before any address is asked, the same for a visitor
 * and for an account, with one way on. Nothing here promises a notice or a date.
 */
export default function RideNoNetwork({ guest }: { guest: boolean }) {
  return <section aria-labelledby="corrida-sem-rede" className="mx-auto w-full max-w-xl space-y-4 px-4 py-8">
    <MapPinOff aria-hidden="true" size={40} className="text-primary" />
    <h2 id="corrida-sem-rede" className="text-2xl font-bold text-gray-800">{t.semRedeTitulo}</h2>
    <p role="status" className="text-base text-gray-700">{t.semRedeTexto}</p>
    <Link to="/" className={simpleButton}>{t.voltarInicio}</Link>
    {!guest && <StopNotice />}
  </section>;
}
