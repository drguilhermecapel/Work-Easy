import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigation2, LocateFixed } from 'lucide-react';
import ErrorAlert from '../../components/ErrorAlert';
import { secondaryButton } from '../../components/admin/styles';

import { useAsync } from '../../lib/useAsync';
import {
  devicePoint,
  reachWaypoint,
  readNavigation,
  recalculateRoad,
  shareDriverEta,
} from '../../services/driverJourney';

const LocalRideMap = lazy(() => import('../../components/mobility/LocalRideMap'));

export default function DriverNavigation(
  { leg, phase, directions = true, disabled = false }: { leg: string; phase: string; directions?: boolean; disabled?: boolean },
) {
  const { data: ctx, error: loadError, loading, reload } = useAsync(() => readNavigation(leg), leg + phase);
  const [road, setRoad] = useState<(Awaited<ReturnType<typeof recalculateRoad>> & {
    position?: { lat: number; lng: number; label: string };
  }) | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const scheduled = ctx?.phase === 'scheduled';
  useEffect(() => {
    if (!scheduled || loading) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') reload();
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [scheduled, loading, reload]);
  if (!ctx) return <ErrorAlert error={loadError} />;
  if (ctx.phase === 'scheduled') {
    return <>
      <p>Os pontos de navegação ficam disponíveis 30 minutos antes do embarque.</p>
      <ErrorAlert error={loadError} />
    </>;
  }
  const target = ctx.target;
  if (!target) return <p>O ponto exato deste trecho está indisponível. Consulte o plantão.</p>;
  const waypoint = ctx.phase === 'boarded' ? ctx.index < ctx.stops.length ? 'Próxima parada' : 'Destino' : 'Embarque';
  const url = new URL('https://www.google.com/maps/dir/');
  url.search = new URLSearchParams({
    api: '1',
    destination: target.lat + ',' + target.lng,
    travelmode: 'driving',
  }).toString();
  const run = async (fn: () => Promise<void>) => {
    if (disabled || busy || loadError || loading) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const actionDisabled = disabled || busy || !!loadError || loading;
  return (
    <section className='space-y-3 rounded-2xl bg-slate-50 p-3 sm:p-4' aria-label='Navegação do trecho'>
      <h3 className='flex items-center gap-2 text-lg font-bold text-slate-950'>
        <Navigation2 size={20} className='shrink-0 text-primary' aria-hidden='true'/>
        {waypoint} · {target.label}
        {!directions && ` (${target.lat}, ${target.lng})`}
      </h3>
      {directions && (
        <>
          {ctx.instruction && <p>{ctx.instruction}</p>}
          <Suspense fallback={<p>Carregando o mapa…</p>}>
            <LocalRideMap
              label='Percurso do motorista'
              points={road?.position ? [road.position, target] : [target]}
              route={road?.geometry.coordinates ?? ctx.geometry?.coordinates}
            />
          </Suspense>
          <button
            className={secondaryButton + ' inline-flex items-center justify-center gap-2'}
            disabled={actionDisabled}
            onClick={() =>
              void run(async () => {
                const p = ctx.simulation ? undefined : await devicePoint();
                const route = await recalculateRoad(leg, ctx, p ? { lat: p.lat, lng: p.lng } : undefined);
                setRoad({ ...route, position: p ? { lat: p.lat, lng: p.lng, label: 'Sua posição ao recalcular' } : undefined });
                setStatus('Trajeto atualizado.');
              })}
          >
            <LocateFixed size={17} aria-hidden='true'/>
            {ctx.simulation ? 'Recalcular com posição de ensaio' : 'Usar minha posição e recalcular o caminho'}
          </button>
          {road && (
            <p>
              {(road.meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km · {road.minutes}
              {' '}
              min estimados pelo mapa viário.
              {['arriving', 'boarded'].includes(ctx.phase) && (
                <button
                  className={secondaryButton}
                  disabled={actionDisabled}
                  onClick={() =>
                    void run(async () => {
                      await shareDriverEta(leg, road.minutes);
                      setStatus('Previsão enviada ao passageiro.');
                    })}
                >
                  Enviar previsão
                </button>
              )}
            </p>
          )}
          {ctx.external_allowed && (
            <details>
              <summary>Usar navegador externo</summary>
              <p>Ao escolher um aplicativo você envia as coordenadas deste ponto ao navegador escolhido.</p>
              <a className='underline mr-4' href={url.href} target='_blank' rel='noopener noreferrer'>
                Google Maps
              </a>
              <a
                className='underline'
                href={'https://maps.apple.com/?daddr=' + target.lat + ',' + target.lng + '&dirflg=d'}
                target='_blank'
                rel='noopener noreferrer'
              >
                Apple Mapas
              </a>
            </details>
          )}
        </>
      )}
      {ctx.phase === 'boarded' && ctx.index < ctx.stops.length && (
        <button
          className={secondaryButton}
          disabled={actionDisabled}
          onClick={() =>
            void run(async () => {
              await reachWaypoint(leg, ctx.index);
              setRoad(null);
              reload();
            })}
        >
          Confirmar parada alcançada
        </button>
      )}
      {directions && ctx.pickup_deviation_seconds != null && (
        <p>
          Diferença entre previsão e chegada ao embarque: {Math.round(ctx.pickup_deviation_seconds / 60)} min.
        </p>
      )}
      <p role='status'>{status}</p>
      <ErrorAlert error={error ?? loadError} />
    </section>
  );
}
