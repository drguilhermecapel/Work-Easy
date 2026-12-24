import { useEffect, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { useHref } from 'react-router-dom';
import { compartilhar as t } from '../../../copy/corrida/compartilhar';
import { useNow } from '../../../lib/useNow';
import { invitePageUrl } from '../../../lib/invitePage';
import { sharePayload } from '../../../platform/share';
import { createRideLink, stopRideLinks } from '../../../services/rideShare';
import type { RideTrip } from '../../../services/rideTrip';
import { formatTime } from '../../cliente/format';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';

const SAID = { shared: t.enviado, copied: t.copiado, cancelled: t.cancelado, unavailable: t.copie };
/** A link about to end is not sent again: a new one is made. */
const SPARE_MS = 5 * 60_000;

/** Shows the trip to somebody without an account, by a link of one hour (plan CP-09). */
export default function RideShareButton({ leg, share, skew }: { leg: string; share: NonNullable<RideTrip['share']>; skew: number }) {
  const page = invitePageUrl(useHref('/corridas/convite'));
  // The server tells the link only once: it lives here until the screen closes
  const [made, setMade] = useState<{ url: string; until: string } | null>(null);
  const [stopped, setStopped] = useState('');
  const [said, setSaid] = useState<string>('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const left = useNow(30_000) + skew;
  const mine = made && Date.parse(made.until) > left ? made : null;
  const theirs = share.until && !(stopped && Date.parse(share.until) <= Date.parse(stopped)) ? share.until : null;
  const until = mine?.until ?? theirs;

  // What happened may be under the emergency button, which stays at the bottom of the screen
  const answer = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (said) answer.current?.scrollIntoView?.({ block: 'center' }); }, [said]);

  const run = async (work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setSaid('');
    setError(undefined);
    try { await work(); } catch (problem) { setError(problem); } finally { working.current = false; setBusy(false); }
  };
  const send = () => run(async () => {
    let link = mine && Date.parse(mine.until) - Date.now() - skew > SPARE_MS ? mine : null;
    if (!link) {
      const { token, expires_at } = await createRideLink(leg);
      // In the fragment, which browsers do not send to any server
      link = { url: `${page}#acompanhar=${token}`, until: expires_at };
      setMade(link);
    }
    setSaid(SAID[await sharePayload({ title: t.titulo, text: t.texto, url: link.url })]);
  });
  const stop = () => run(async () => {
    await stopRideLinks(leg);
    setStopped(until ?? '');
    setMade(null);
    setSaid(t.parou);
  });

  const offer = share.open && page;
  if (!offer && !until && !said) return null;
  return <div className="space-y-2">
    {offer && <Button type="button" variant="simple" disabled={busy} onClick={send}><Share2 size={20} aria-hidden="true" /> {busy && !until ? t.preparando : mine ? t.denovo : t.botao}</Button>}
    {offer && !until && !said && <p>{t.explica}</p>}
    <p role="status" ref={answer}>{said}</p>
    {mine && said === t.copie && <p className="break-words">{mine.url}</p>}
    <ErrorAlert error={error} />
    {until && <>
      <p>{t.ate(formatTime(new Date(until)))}</p>
      <Button type="button" variant="simpleSecondary" disabled={busy} onClick={stop}>{t.parar}</Button>
    </>}
  </div>;
}
