import { useId, useState } from 'react';
import Card from '../ui/Card';
import { linkClass, secondaryButton } from '../ui/classes';
import { externalLinkProps } from '../../platform/external';
import type { RidePoint } from '../../platform/rideApps';
import ExternalRideApps from './ExternalRideApps';
import { WorldPointInput, type WorldPoint } from './WorldPointInput';

// Direct entry of the Central de Mobilidade (20261213130000): two addresses from anywhere in the
// world, then the other ride apps open with them. No route is measured, no price is shown and
// nothing here uses the WorkEasy network, so it also serves where that network does not operate.
// The two points stay in this page: the server only records which app was chosen.

const OSM = externalLinkProps('https://www.openstreetmap.org/copyright');

/** The point as the link of a ride app carries it: the address with its city, in one line. */
const linkPoint = (point: WorldPoint): RidePoint => ({
  latitude: point.lat,
  longitude: point.lng,
  label: point.context ? `${point.label}, ${point.context}` : point.label,
});
const same = (a: WorldPoint, b: WorldPoint) => Math.abs(a.lat - b.lat) < 0.0001 && Math.abs(a.lng - b.lng) < 0.0001;

export default function DirectRideRequest({ startClosed = false, level = 2, destination: typed = '' }: {
  /** Beside the request of the WorkEasy network: the card opens when the person asks for it. */
  startClosed?: boolean;
  level?: 2 | 3;
  /** Destination text typed in the Home's ride entry: it fills the destination field, unsearched. */
  destination?: string;
}) {
  const title = useId();
  const [open, setOpen] = useState(!startClosed);
  const [origin, setOrigin] = useState<WorldPoint | null>(null);
  const [destination, setDestination] = useState<WorldPoint | null>(null);
  const Heading = level === 2 ? 'h2' : 'h3';
  const ready = origin && destination && !same(origin, destination);
  return (
    <Card as="section" labelledBy={title} className="space-y-4">
      <Heading id={title} className="text-xl font-bold tracking-tight">Pedir por outro aplicativo</Heading>
      <p className="text-sm">
        Informe o embarque e o destino, em qualquer cidade, e abra a viagem no aplicativo que escolher. O pedido, o preço e o
        pagamento ficam no aplicativo escolhido.
      </p>
      {!open ? (
        <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>
          Informar embarque e destino
        </button>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            <WorldPointInput name="Embarque" value={origin} onChange={setOrigin} near={destination} />
            <WorldPointInput name="Destino" value={destination} onChange={setDestination} near={origin} initialText={typed} />
          </div>
          {origin && destination && !ready && <p role="alert" className="text-red-700">O embarque e o destino são o mesmo ponto. Troque um deles.</p>}
          {!ready && !(origin && destination) && <p className="text-sm">Os aplicativos aparecem depois de escolher os dois pontos.</p>}
          {ready && (
            <ExternalRideApps
              routeId={`direct:${origin.lat},${origin.lng};${destination.lat},${destination.lng}`}
              points={{ origin: linkPoint(origin), destination: linkPoint(destination) }}
              level={level === 2 ? 3 : 4}
            />
          )}
          <p className="text-xs text-gray-600">
            Busca de endereços com dados do OpenStreetMap. {OSM && <a className={linkClass} {...OSM}>© Colaboradores do OpenStreetMap</a>}
          </p>
        </>
      )}
    </Card>
  );
}
