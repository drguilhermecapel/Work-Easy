import type { ReactNode } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import DirectRideRequest from '../../components/mobility/DirectRideRequest';
import RideMoreOptions from '../../components/mobility/screen/RideMoreOptions';
import RideNoNetwork from '../../components/mobility/screen/RideNoNetwork';
import RideNotifyMe from '../../components/mobility/screen/RideNotifyMe';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { tela as t } from '../../copy/corrida/tela';
import type { RideDraft } from '../../lib/rideDraft';
import { useAsync } from '../../lib/useAsync';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../../config/features';
import { externalRideDirectPublic } from '../../services/rideInterest';
import { getRideDashboard } from '../../services/rides';
import { rideScreenState } from './rideScreenState';

interface Props {
  guest: boolean;
  offlineDemo: boolean;
  userId: string;
  destination: string;
  resumed?: RideDraft;
  /** The current passenger page, still used while a ride is under way or the WorkEasy network takes requests. */
  legacy: () => ReactNode;
}

/**
 * The single ride screen (plan CP-01), behind `ui_journeys.corrida`. One state at a time, read from the server:
 * the points first, then other apps or an honest "not here yet". No links to modalities, family, company, fleet,
 * rehearsal or the example; driving sits under "Mais opções".
 */
export default function RideScreen({ guest, offlineDemo, userId, destination, resumed, legacy }: Props) {
  const signedIn = !guest && !offlineDemo;
  const dashboard = useAsync(() => signedIn ? getRideDashboard() : Promise.resolve(null), JSON.stringify([signedIn, userId]));
  // Plan CP-03: other apps for a visitor, only while the server lists them (decision 18 switch). A failed read
  // leaves the visitor as before: choose the points, then sign in.
  const visitorApps = useAsync(() => guest && !offlineDemo ? externalRideDirectPublic().catch(() => []) : Promise.resolve([]),
    JSON.stringify([guest, offlineDemo]));
  // Plan CP-02: address switches of decision 18 (all off by default). Until read, the defaults apply.
  const settings = useAsync(() => loadPublicSettings().catch(() => DEFAULT_SETTINGS), 'ride-address');
  const state = rideScreenState({ guest, offlineDemo, userId, dashboard: dashboard.data });
  if (!state) {
    if (dashboard.loading || !dashboard.error) return <div className="mx-auto max-w-xl px-4 py-8"><Loading label={t.carregando} lines={2} /></div>;
    return <div className="mx-auto max-w-xl space-y-3 px-4 py-8">
      <ErrorAlert error={dashboard.error} />
      <Button type="button" variant="simple" onClick={dashboard.reload}>{t.tentarDeNovo}</Button>
    </div>;
  }
  if (state === 'em_viagem' || state === 'com_rede') return <>{legacy()}</>;
  return <>
    <h1 className="sr-only">{t.titulo}</h1>
    {state === 'sem_rede' ? <RideNoNetwork><RideNotifyMe guest={false} primary /></RideNoNetwork> : <>
      <DirectRideRequest simple guest={state === 'visitante'} offlineDemo={state === 'demo'}
        direct={state === 'outros_apps' || (state === 'visitante' && (visitorApps.data?.length ?? 0) > 0)}
        initial={resumed} destination={destination} addressFlags={(settings.data ?? DEFAULT_SETTINGS).rideAddress} />
      {state !== 'demo' && <div className="mx-auto w-full max-w-xl px-4 pb-4"><RideNotifyMe guest={state === 'visitante'} /></div>}
    </>}
    <RideMoreOptions guest={!signedIn} />
  </>;
}
