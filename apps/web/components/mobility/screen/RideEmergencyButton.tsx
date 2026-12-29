import { Suspense, useState } from 'react';
import { Phone, ShieldAlert } from 'lucide-react';
import { emergencia as t } from '../../../copy/corrida/compartilhar';
import { lazyPiece } from '../../../lib/lazyPiece';
import { currentMarket } from '../../../lib/market';
import BottomSheet from '../../ui/BottomSheet';
import Button from '../../ui/Button';
import { simpleButton } from '../../ui/classes';

// Without its file the sheet keeps the button that calls
const SafetyPanel = lazyPiece<{ leg: string; simple?: boolean }>(() => import('../safety/RideSafety').then(module => ({ default: module.SafetyPanel })));

/** Always in reach while the ride is under way: one tap opens the call and the safety panel (plan CP-09). */
export default function RideEmergencyButton({ leg, simulation }: { leg: string; /** A test ride never calls. Undefined while the ride was not read: whoever may be in danger has the call. */ simulation?: boolean }) {
  const [open, setOpen] = useState(false);
  const { emergencyPhone } = currentMarket();
  return <>
    {/* In sight while the page scrolls, just above the bottom menu of a phone, as components/ui/ActionBar.tsx */}
    <div className="sticky bottom-0 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 mt-3 bg-white py-2">
      <Button type="button" variant="simpleSecondary" className="text-red-700" onClick={() => setOpen(true)}><ShieldAlert size={20} aria-hidden="true" /> {t.botao}</Button>
    </div>
    <BottomSheet open={open} title={t.botao} onClose={() => setOpen(false)}>
      <div className="space-y-4">
        {/* Does not wait for the panel: it works without the network */}
        {simulation ? <p>{t.ensaio}</p> : <>
          <a className={simpleButton} href={`tel:${emergencyPhone}`}><Phone size={20} aria-hidden="true" /> {t.ligar(emergencyPhone)}</a>
          <p>{t.explica}</p>
        </>}
        <Suspense fallback={<p role="status">{t.carregando}</p>}><SafetyPanel simple leg={leg} /></Suspense>
      </div>
    </BottomSheet>
  </>;
}
