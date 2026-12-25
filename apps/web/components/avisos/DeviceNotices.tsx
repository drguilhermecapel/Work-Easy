import React, { useState } from 'react';
import { BellRing } from 'lucide-react';
import Button from '../ui/Button';
import FoldRow from '../ui/FoldRow';
import { cardSurface } from '../ui/classes';
import { avisos } from '../../copy/comum/avisos';
import { useAsync } from '../../lib/useAsync';
import { disablePush, enablePush, pushState } from '../../platform/notifications';
import { IphoneSteps } from './InstallCard';

const t = avisos.conta;

/** Minha conta: turns the notices of this device on and off, and says what to do where they cannot be on (FD-10). */
const DeviceNotices: React.FC<{ userId: string }> = ({ userId }) => {
  const state = useAsync(() => pushState(userId), `push-state:${userId}`);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (!state.data || state.data === 'off') return null;

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setFailed(false);
    setSaid(null);
    try {
      setSaid(await action());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      state.reload();
    }
  };

  return (
    <section aria-label={t.title} className={cardSurface}>
      <FoldRow title={<h2>{t.title}</h2>} icon={<BellRing size={20} className="shrink-0 text-primary" aria-hidden="true" />}>
        <div className="space-y-4 px-4 pb-4">
          {state.data === 'on' && (
            <>
              <p className="text-base text-gray-700">{t.ligado}</p>
              <Button
                variant="simpleSecondary"
                disabled={busy}
                // Without the internet the browser forgets the address all the same, and the server drops it later
                onClick={() => void run(() => disablePush().then(() => t.desligado, () => t.desligado))}
              >
                {busy ? t.desligando : t.desligar}
              </Button>
            </>
          )}
          {state.data === 'ask' && (
            <>
              <p className="text-base text-gray-700">{t.texto}</p>
              <Button variant="simple" disabled={busy} onClick={() => void run(async () => ((await enablePush(userId)) === 'on' ? avisos.pronto : null))}>
                {busy ? avisos.ligando : avisos.ligar}
              </Button>
            </>
          )}
          {state.data === 'blocked' && <p className="text-base text-gray-700">{t.bloqueado} {t.desbloquear}</p>}
          {state.data === 'unsupported' && <p className="text-base text-gray-700">{t.semSuporte}</p>}
          {state.data === 'install' && (
            <>
              <p className="text-base text-gray-700">{t.iphone}</p>
              <IphoneSteps />
            </>
          )}
          {said && <p role="status" className="text-base text-green-800">{said}</p>}
          {failed && <p role="alert" className="text-base text-red-700">{avisos.falhou}</p>}
        </div>
      </FoldRow>
    </section>
  );
};

export default DeviceNotices;
