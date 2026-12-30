import { busca as t } from '../../copy/endereco/busca';
import { reverseAddress, splitNumber, type AddressPoint } from '../../services/addressSearch';

/** The index of streets is one download of about 1 MB: on a weak network the point goes on without a name. */
const INDEX_LIMIT_MS = 4000;

/** Named by the nearest street of the index that comes with the app, so that whoever drives reads a place (O35). */
async function nearStreet(point: AddressPoint): Promise<AddressPoint> {
  let timer = 0;
  try {
    const near = await Promise.race([
      import('../../lib/rideStreetIndex').then(({ nearestStreet }) => nearestStreet(point)),
      new Promise<null>(resolve => { timer = window.setTimeout(() => resolve(null), INDEX_LIMIT_MS); }),
    ]);
    return near ? { ...point, label: t.pertoDe(near.label), context: near.district } : point;
  } catch {
    return point;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * A position of the device, or a pin of the map, as an address point. The network is asked for its address only with
 * `reverse` (switch of decision 18); without it, or without an answer, the street comes from the index of the app.
 */
export async function pointHere(coords: { lat: number; lng: number }, reverse: boolean, label: string = t.minhaPosicao): Promise<AddressPoint> {
  const here: AddressPoint = { label, context: '', lat: coords.lat, lng: coords.lng, approximate: true };
  if (!reverse) return nearStreet(here);
  try {
    const found = await reverseAddress(coords);
    if (!found) return nearStreet(here);
    const parts = splitNumber(found.label);
    return { ...found, label: parts ? t.perto(parts[0], parts[1]) : found.label, lat: coords.lat, lng: coords.lng, approximate: true };
  } catch {
    return nearStreet(here); // The point itself is known.
  }
}

/** True only when the person already allowed the position before: asking for it here never opens the browser's question. */
export async function positionAllowed(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted';
  } catch {
    return false;
  }
}
