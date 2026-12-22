import { useState, type ReactNode } from 'react';
import { online as copy } from '../../copy/corrida/online';
import { currentMarket } from '../../lib/market';
import { startPresence, stopPresence } from '../../platform/driverPresence';
import Button from '../ui/Button';
import { useDriverPresence } from './useDriverPresence';

const clock = (at: string) => {
  const { locale, timeZone } = currentMarket();
  return new Date(at).toLocaleTimeString(locale, { timeZone, hour: '2-digit', minute: '2-digit' });
};

/**
 * Plan DM-02: one button to be online. `children` is the older control by declared shift, which stays on the website and
 * wherever the location of the device is off.
 */
export default function DriverOnline({ userId, onChange, children }: { userId: string; onChange: () => void; children: ReactNode }) {
  const { presence, native, data, loading, reload } = useDriverPresence(userId, onChange);
  const { status } = presence;
  const [asking, setAsking] = useState(false);

  if (loading && !data) return native ? null : children;
  if (!data?.available && status === 'offline') return children;
  if (!native) return (
    <div className="mt-4 space-y-2 rounded-xl bg-white p-4 text-base text-slate-900">
      <p className="font-semibold">{copy.noSite}</p>
      <p>{copy.noSiteMotivo}</p>
      {children}
    </div>
  );

  const start = (consent: boolean) => {
    setAsking(false);
    void startPresence(userId, consent);
  };
  if (asking) return (
    <section aria-labelledby="driver-consent" className="mt-4 space-y-3 rounded-xl bg-white p-4 text-base text-slate-900">
      <h3 id="driver-consent" className="font-bold">{copy.autorizacao}</h3>
      {copy.autorizacaoTexto.map(line => <p key={line}>{line}</p>)}
      <Button variant="simple" onClick={() => start(true)}>{copy.concordo}</Button>
      <Button variant="simpleSecondary" onClick={() => setAsking(false)}>{copy.agoraNao}</Button>
    </section>
  );
  const on = status === 'online' || status === 'reconnecting';
  return (
    <section aria-label={copy.titulo} className="mt-4 space-y-3 rounded-xl bg-white p-4 text-base text-slate-900">
      <div role="status" className="space-y-1">
        {on && <p className="font-bold">{copy.ligado}</p>}
        {status === 'reconnecting' && <p>{copy.reconectando}</p>}
        {on && presence.notice && <p>{copy.avisos[presence.notice]}</p>}
        {status === 'offline' && presence.problem && <p>{copy.problemas[presence.problem]}</p>}
      </div>
      {on && <>
        {presence.until && <p>{copy.ate(clock(presence.until))}</p>}
        <p>{copy.bloqueada}</p>
        <p>{presence.alerts ? copy.comAviso : copy.semAviso}</p>
      </>}
      {on
        ? <Button variant="simpleSecondary" onClick={() => void stopPresence()}>{copy.sair}</Button>
        : <Button variant="simple" disabled={status === 'starting'} onClick={() => (data?.consented ? start(false) : setAsking(true))}>
            {status === 'starting' ? copy.entrando : copy.ficar}
          </Button>}
      {status === 'offline' && data?.consented && (
        <Button variant="simpleSecondary" onClick={() => void stopPresence(true).then(reload)}>{copy.retirar}</Button>
      )}
    </section>
  );
}
