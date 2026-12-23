import { useState, type ReactNode } from 'react';
import RideMapOnDemand from '../../components/mobility/RideMapOnDemand';
import RideChat from '../../components/mobility/screen/RideChat';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { simpleScope } from '../../components/ui/simpleScope';
import { motorista as t } from '../../copy/corrida/motorista';
import { markAtPickup } from '../../services/driverDossier';
import { reachWaypoint, type NavigationContext } from '../../services/driverJourney';
import { transitionRide, type RideLeg } from '../../services/rides';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';
import BoardingCode from './BoardingCode';
import NavButton from './NavButton';
import PickupWait from './PickupWait';

interface Props extends Pick<ConsoleActions, 'busy' | 'run'> {
  leg: RideLeg;
  state: 'a_caminho' | 'no_local' | 'em_viagem';
  /** Null when the point could not be read: the actions of the ride stay. */
  nav: NavigationContext | null;
}

/** From the acceptance to the end of the ride: where to go and one main button. Mount it with the leg and its status as key. */
export default function DriveTrip({ leg, state, nav, busy, run }: Props) {
  // Which target the driver already opened in the map: from then on, arriving is the main action
  const [opened, setOpened] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const target = nav?.target;
  const index = nav?.index ?? 0;
  const stopsLeft = state === 'em_viagem' && !!nav && index < nav.stops.length;

  const arrive = () => {
    setConfirming(false);
    if (state === 'a_caminho') return void run(`${leg.id}:at-pickup`, () => markAtPickup(leg.id));
    if (stopsLeft) return void run(`${leg.id}:stop-${index}`, () => reachWaypoint(leg.id, index));
    void run(`${leg.id}:completed`, key => transitionRide(leg.id, 'completed', key));
  };
  // Far from the point by the position of the phone: ask once. Without a position, trust the driver.
  const tapArrive = () => nav?.near === false ? setConfirming(true) : arrive();

  let actions: ReactNode;
  if (state === 'no_local') actions = <><BoardingCode leg={leg.id} busy={busy} run={run} /><div className={`space-y-3 ${simpleScope}`}><PickupWait leg={leg.id} busy={busy} run={run} /></div></>;
  else if (leg.status === 'accepted') actions = <Button variant="simple" disabled={busy}
    onClick={() => void run(`${leg.id}:arriving`, key => transitionRide(leg.id, 'arriving', key))}>{t.caminho.estouIndo}</Button>;
  else {
    const navigates = !!target && nav!.external_allowed;
    const navFirst = navigates && state === 'a_caminho' && opened !== index && nav!.near !== true;
    const go = navigates && <NavButton key="nav" point={target} main={navFirst} onOpen={() => setOpened(index)} />;
    const done = <Button key="done" variant={navFirst ? 'simpleSecondary' : 'simple'} disabled={busy} onClick={tapArrive}>
      {state === 'a_caminho' ? t.caminho.cheguei : stopsLeft ? t.viagem.chegueiParada : t.viagem.finalizar}
    </Button>;
    actions = navFirst ? [go, done] : [done, go];
  }

  return <>
    {state === 'no_local' ? <p>{t.local.ajuda}</p>
      : target ? <p>{state === 'a_caminho' ? t.caminho.embarque : stopsLeft ? t.viagem.parada : t.viagem.destino} <strong className="block text-xl break-words">{target.label}</strong></p>
      : <><p><strong className="block text-xl break-words">{state === 'a_caminho' ? leg.origin : leg.destination}</strong></p><p>{t.navegar.semPonto}</p></>}
    {nav?.instruction && <p>{nav.instruction}</p>}
    {actions}
    {/* Without an app to open, the map of the screen shows the way */}
    {target && !nav!.external_allowed && state !== 'no_local' && <RideMapOnDemand label={t.navegar.mapa} points={[target]} route={nav!.geometry?.coordinates} />}
    <RideChat leg={leg.id} texts={t.chat} />
    <div className={simpleScope}>
      <ConfirmDialog open={confirming} title={t.longe.titulo} confirmLabel={t.longe.sim} cancelLabel={t.longe.nao}
        onConfirm={arrive} onCancel={() => setConfirming(false)}>{t.longe.texto}</ConfirmDialog>
    </div>
  </>;
}
