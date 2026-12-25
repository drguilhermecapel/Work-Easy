import { useState } from 'react';
import BottomSheet from '../../components/ui/BottomSheet';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import { motorista } from '../../copy/corrida/motorista';
import { stopLeg, type StopReason } from '../../services/driverJourney';
import type { RideLeg } from '../../services/rides';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';

const t = motorista.parar;
const REASONS = {
  cancelled: ['passenger_absent', 'passenger_asked', 'car', 'safety', 'other'],
  unknown: ['accident', 'car', 'passenger_asked', 'safety', 'other'],
} as const satisfies Record<string, readonly StopReason[]>;

/** The two ways out of a ride. Each one asks why and only then acts. */
export default function StopRide({ leg, busy, run }: Pick<ConsoleActions, 'busy' | 'run'> & { leg: RideLeg }) {
  const [to, setTo] = useState<keyof typeof REASONS | null>(null);
  const [reason, setReason] = useState<StopReason | null>(null);
  // Confirmed without a reason: the button never goes pale, a line says what is missing
  const [early, setEarly] = useState(false);
  const cancelling = to === 'cancelled';
  const ask = (next: keyof typeof REASONS) => { setReason(null); setEarly(false); setTo(next); };
  const confirm = () => {
    if (!to) return;
    if (!reason) return setEarly(true);
    setTo(null);
    void run(`${leg.id}:${to}`, key => stopLeg(leg.id, key, to, reason));
  };
  return <>
    {leg.can_cancel && leg.status !== 'boarded' && <Button variant="simpleSecondary" disabled={busy} onClick={() => ask('cancelled')}>{t.cancelar}</Button>}
    <Button variant="simpleSecondary" disabled={busy} onClick={() => ask('unknown')}>{t.problema}</Button>
    <BottomSheet open={!!to} title={cancelling ? t.cancelarTitulo : t.problemaTitulo} onClose={() => setTo(null)}
      footer={<Button variant="simple" disabled={busy} onClick={confirm}>{cancelling ? t.confirmarCancelar : t.confirmarProblema}</Button>}>
      <div className="space-y-4">
        <p>{cancelling ? t.cancelarTexto : t.problemaTexto}</p>
        <Chips legend={t.motivo} value={reason} error={early && !reason ? t.faltaMotivo : null} onChange={value => setReason(value as StopReason)}
          options={REASONS[to ?? 'unknown'].map(value => ({ value, label: t.motivos[value] }))} />
      </div>
    </BottomSheet>
  </>;
}
