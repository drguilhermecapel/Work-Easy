import { db, unwrap, unwrapMaybe } from './client';
import type { NeighborhoodRow } from './types';

/** Every place served, by name: the bairros of São Paulo and the cities of its region (public read). */
export const listNeighborhoods = async (): Promise<NeighborhoodRow[]> =>
  unwrap<NeighborhoodRow[]>(await db().from('neighborhoods').select('id, city, name, slug, zone').order('name', { ascending: true }));

/** The name of one place, or null when it is not there. */
export const getPlaceName = async (id: string): Promise<string | null> =>
  unwrapMaybe<{ name: string }>(await db().from('neighborhoods').select('name').eq('id', id).maybeSingle())?.name ?? null;
