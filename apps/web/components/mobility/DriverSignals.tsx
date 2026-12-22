import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { db } from '../../services/client';
import { enableRideAlerts, startRideLocation } from '../../platform/rideSignals';
import { usePresence } from '../../platform/presenceStore';
import { secondaryButton } from '../ui/classes';

const button = secondaryButton;
function SignalControl({ legId }: { legId?: string }) {
  const active = useRef<AbortController | null>(null);
  const [status, setStatus] = useState('');
  const [on, setOn] = useState(false);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [legId],
  );
  // Online by the app (plan DM-02), the position and the alerts already come from there: one watcher at a time
  const covered = usePresence().status !== 'offline';
  useEffect(() => { if (covered) { active.current?.abort(); active.current = null; } }, [covered]);
  if (!Capacitor.isNativePlatform() || covered) return null;
  async function toggle() {
    if (active.current) {
      active.current.abort();
      active.current = null;
      setOn(false);
      setStatus('Desativado.');
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setOn(true);
    setStatus('Solicitando autorização…');
    const update = (text: string) => {
      if (!controller.signal.aborted) setStatus(text);
    };
    const reset = () => {
      controller.abort();
      active.current = null;
      setOn(false);
    };
    try {
      if (legId) await startRideLocation(legId, controller.signal, update);
      else await enableRideAlerts(controller.signal, update, reset);
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus(error instanceof Error ? error.message : 'Não foi possível ativar.');
        reset();
      }
    }
  }
  return (
    <div>
      <button type="button" className={button} onClick={toggle}>
        {on ? 'Desativar' : 'Ativar'} {legId ? 'localização deste trecho' : 'alertas de ofertas'}
      </button>
      <p role="status" className="text-sm">
        {status}
      </p>
    </div>
  );
}

export default function DriverSignals({ legId, canLocate = false }: { legId: string; canLocate?: boolean }) {
  const [minutes, setMinutes] = useState('');
  const [status, setStatus] = useState('');
  return (
    <div className="space-y-2">
      {canLocate && <SignalControl key={legId} legId={legId} />}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const { error } = await db().rpc('ride_report_eta', { p_leg: legId, p_minutes: Number(minutes) });
          setStatus(error ? 'Falha ao enviar a previsão.' : 'Previsão enviada.');
        }}
      >
        <label className="text-sm">
          Previsão de chegada (minutos)
          <input
            className="ml-2 w-20 rounded border p-2"
            type="number"
            required
            min={1}
            max={180}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <button className={button}>Informar previsão</button>
      </form>
      <p role="status" className="text-sm">
        {status}
      </p>
    </div>
  );
}
/** Only the position of the ride, for the driver's own screen, where no time of arrival is typed (plan DM-04). */
export function RideSignal({ legId }: { legId: string }) {
  return <SignalControl key={legId} legId={legId} />;
}
export function DriverAlerts() {
  return <SignalControl />;
}
