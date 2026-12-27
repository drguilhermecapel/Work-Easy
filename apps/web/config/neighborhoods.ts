// Neighborhoods for the concierge request form and the SEO pages (no backend). With a
// backend, the list comes from the `neighborhoods` table, whose ids the request needs;
// both are seeded from the same file, data/neighborhoods.json: the 96 districts of São Paulo and, one row each, the
// other 38 cities of its metropolitan region (DD246).

import districts from '../data/neighborhoods.json';
import { DEFAULT_MARKET } from '../lib/market';

export const DEFAULT_CITY = DEFAULT_MARKET.city;

/** The zone of the other cities of the metropolitan region. */
export const METRO_ZONE = 'Grande São Paulo';

export interface LocalNeighborhood {
  name: string;
  slug: string;
  zone: string;
  city: string;
}

const isNeighborhood = (value: unknown): value is LocalNeighborhood =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as LocalNeighborhood).name === 'string' &&
  typeof (value as LocalNeighborhood).slug === 'string';

const fromDataFile = (): LocalNeighborhood[] =>
  (districts as unknown[]).filter(isNeighborhood).map(n => ({ name: n.name, slug: n.slug, zone: typeof n.zone === 'string' ? n.zone : '', city: (n as { city?: string }).city ?? DEFAULT_CITY }));

const sortByName = (list: LocalNeighborhood[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, DEFAULT_MARKET.locale));

/** Every place served. */
export const LOCAL_NEIGHBORHOODS: LocalNeighborhood[] = sortByName(fromDataFile());
