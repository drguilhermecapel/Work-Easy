import { invokeFunction } from './client';
import { db } from './client';
import { reverseWorldPlace, type WorldPlace } from './rideLocalMap';

// The single address field (plan CP-02). The provider is always called by the server (ride-geocode), so no
// new host enters the page; the switches of decision 18 decide when (config/features: rideAddress).

/** A chosen point, as the ride screens use it. Never shown in degrees. */
export interface AddressPoint {
  label: string;
  context: string;
  lat: number;
  lng: number;
  area?: string | null;
  approximate?: boolean;
  source?: 'geoapify';
}

const TIMEOUT_MS = 15000;
const cache = new Map<string, { places: WorldPlace[]; capped: boolean }>();

/** Places for the text; the same text (and nearby point) is asked only once per page. */
export async function searchAddresses(text: string, near?: { lat: number; lng: number } | null) {
  const key = JSON.stringify([text.trim().toLowerCase(), near ? [Math.round(near.lat * 100), Math.round(near.lng * 100)] : null]);
  const known = cache.get(key);
  if (known) return known;
  const body: Record<string, unknown> = { q: text, provider: 'geoapify' };
  if (near) body.near = { lat: near.lat, lng: near.lng };
  const answer = await invokeFunction<{ places: WorldPlace[]; capped?: boolean }>('ride-geocode', body, TIMEOUT_MS);
  const result = { places: answer.places ?? [], capped: answer.capped === true };
  if (cache.size > 50) cache.clear();
  cache.set(key, result);
  return result;
}

/** The street nearest to a point, or null. Allowed only with the `reverse` switch (the server checks it too). */
export const reverseAddress = (point: { lat: number; lng: number }) => reverseWorldPlace(point);

/**
 * The house numbers of an address as a person writes it: "Rua Vergueiro 1000", "Rua 25 de Março, nº 500 - Sé". A number that
 * belongs to the name ("9 de Julho", "Rua 3"), to the kilometre of a road or to the apartment is not one, nor is a CEP.
 */
export function houseNumbers(text: string): string[] {
  const words = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/\b\d{5}[-\s]?\d{3}\b/g, ' ').replace(/n[º°]\.?\s*(?=\d)/gi, ' ').split(/[\s,]+/).filter(Boolean);
  return words.filter((word, at) => /^[1-9]\d{0,4}[a-z]?$/i.test(word) && at > 0
    && !/^(d[aeo]s?)$/i.test(words[at + 1] ?? '')
    && !/^(km|quilometro|ap|apt|apto|apartamento|casa|bloco|bl|andar|sala|lote|quadra|portao|plataforma|piso|loja|torre|saida|cep)\.?$/i.test(words[at - 1])
    && !(at === 1 && /^(r|rua|av|avda|avenida|al|alameda|pca|praca|tv|travessa|estr|estrada|rod|rodovia|viela|passagem|largo|viaduto|vila)\.?$/i.test(words[0])));
}

/** True when the label already carries a house number. */
export const hasNumber = (label: string) => houseNumbers(label).length > 0;

/** "Rua X, 120 — Bairro": the label and the first part of the context. */
export function addressLine(point: Pick<AddressPoint, 'label' | 'context'>) {
  const district = point.context.split(/[,·]/)[0]?.trim();
  return district && district !== point.label ? `${point.label} — ${district}` : point.label;
}

/** "Rua X, 120" becomes ["Rua X", "120"]; a label without a number answers null. */
export function splitNumber(label: string): [street: string, number: string] | null {
  const match = /^(.*?),\s*(\d+[A-Za-z]?)\b/.exec(label);
  return match ? [match[1], match[2]] : null;
}

/** Puts Casa or Trabalho on one of the person's favorites (null removes it). */
export async function setPlaceTag(id: string, tag: 'casa' | 'trabalho' | null) {
  // The generated types cannot say that the database accepts null here (null removes the tag).
  const { error } = await db().rpc('ride_set_place_tag', { p_id: id, p_tag: tag as string });
  if (error) throw error;
}

/** Forgets what was asked on this page (tests). */
export const clearAddressCache = () => cache.clear();
