import React, { useState } from 'react';
import { BellRing } from 'lucide-react';
import Button from '../ui/Button';
import { cardClassRoomy } from '../ui/classes';
import { avisos } from '../../copy/comum/avisos';
import { cardPaused, pauseCard } from '../../lib/cardPause';
import { useAsync } from '../../lib/useAsync';
import { enablePush, pushState } from '../../platform/notifications';
import InstallCard from './InstallCard';

/**
 * Offers the notices of this device after something the person finished: a request sent, a registration under review.
 * One sentence and one button; the browser asks for permission only after the tap. One card at a time: whoever has the
 * notices settled (or an iPhone that needs it first) sees the home screen card instead.
 */
const PushOptIn: React.FC<{ userId: string; moment: 'pedido' | 'cadastro' }> = ({ userId, moment }) => {
  const state = useAsync(() => pushState(userId), `push-state:${userId}`);
  const [paused, setPaused] = useState(() => cardPaused('avisos'));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const text = avisos[moment];

  if (done) {
    return (
      <p role="status" className="rounded-2xl border border-green-100 bg-green-50 p-4 text-base text-green-800">
        {avisos.pronto}
      </p>
    );
  }
  if (!state.data || state.data === 'off') return null;
  if (state.data !== 'ask') return <InstallCard />;
  if (paused) return null;

  const later = () => {
    pauseCard('avisos');
    setPaused(true);
  };
  const turnOn = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const answer = await enablePush(userId);
      if (answer === 'on') setDone(true);
      // Refused or closed the browser's question: not asked again on every visit
      else later();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="avisos-titulo" className={`${cardClassRoomy} space-y-3`}>
      <h2 id="avisos-titulo" className="flex items-center gap-2 text-lg font-bold text-gray-800">
        <BellRing size={22} className="shrink-0 text-primary" aria-hidden="true" /> {text.title}
      </h2>
      <p className="text-base text-gray-700">{text.text}</p>
      {failed && <p role="alert" className="text-base text-red-700">{avisos.falhou}</p>}
      <Button variant="simple" disabled={busy} onClick={() => void turnOn()}>{busy ? avisos.ligando : avisos.ligar}</Button>
      <Button variant="simpleSecondary" disabled={busy} onClick={later}>{avisos.depois}</Button>
    </section>
  );
};

export default PushOptIn;
