import { OCCUPATIONS } from './index';
import { groupFamilies, type Family } from './groups.mjs';
import { askedByRequest } from './rideDrivers.mjs';
import type { Occupation } from './types';
import type { LexicalEngine } from './lexicalSearch';
import { normalize, searchOccupations } from '../utils/search';

export interface CatalogMatch extends Family<Occupation> {
  /** An exact term or single result can open a service without an extra step. */
  direct: boolean;
}

/** The search of before plan SC-02, by name and synonym: for the old journey, or when the engine did not load. */
const byName = (query: string): Occupation[] => searchOccupations(OCCUPATIONS, query, OCCUPATIONS.length);

/**
 * What the simple screens answer to who needs a service: one by one, best first, never the groups of searchCatalog.
 * Once the engine is loaded its answer is final, even when it is nothing.
 */
export const searchServices = (query: string, engine?: LexicalEngine): Occupation[] => {
  if (query.trim().length < 2) return [];
  return engine ? engine.services(query) : byName(query).filter(askedByRequest);
};

/**
 * Apply the limit to groups, never cut off the choices inside a group. With `engine` (plan SC-02, loaded when
 * the journey's switch is on) lay phrases are understood; without it the old name and synonym search answers.
 */
export const searchCatalog = (query: string, limit: number, engine?: LexicalEngine): CatalogMatch[] => {
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  return groupFamilies(engine ? engine.rank(query) : byName(query)).slice(0, limit).map(group => {
    const first = group.items[0];
    const direct = group.items.length === 1 || normalize(first.name) === q ||
      (normalize(group.name) !== q && first.synonyms.some(s => normalize(s) === q));
    return { ...group, direct };
  });
};

export const suggestionHref = ({ direct, items, name }: CatalogMatch) => direct
  ? `/servicos/${items[0].slug}`
  : `/categorias/${items[0].areaSlug}?grupo=${encodeURIComponent(name)}`;
