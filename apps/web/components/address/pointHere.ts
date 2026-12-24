import { busca as t } from '../../copy/endereco/busca';
import { reverseAddress, splitNumber, type AddressPoint } from '../../services/addressSearch';

/** A position of the device as an address point. It becomes a street name only with `reverse` (switch of decision 18). */
export async function pointHere(coords: { lat: number; lng: number }, reverse: boolean): Promise<AddressPoint> {
  const here: AddressPoint = { label: t.minhaPosicao, context: '', lat: coords.lat, lng: coords.lng, approximate: true };
  if (!reverse) return here;
  try {
    const found = await reverseAddress(coords);
    if (!found) return here;
    const parts = splitNumber(found.label);
    return { ...found, label: parts ? t.perto(parts[0], parts[1]) : found.label, lat: coords.lat, lng: coords.lng, approximate: true };
  } catch {
    return here; // The point itself is known.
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
