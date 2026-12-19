import { OCCUPATIONS } from './index';
import { groupFamilies, type Family } from './groups.mjs';
import type { Occupation } from './types';
import { normalize, searchOccupations } from '../utils/search';

export interface CatalogMatch extends Family<Occupation> {
  /** An exact term or single result can open a service without an extra step. */
  direct: boolean;
}

/** Apply the limit to groups, never cut off the choices inside a group. */
export const searchCatalog = (query: string, limit: number): CatalogMatch[] => {
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  const ranked = searchOccupations(OCCUPATIONS, query, OCCUPATIONS.length);
  return groupFamilies(ranked).slice(0, limit).map(group => {
    const first = group.items[0];
    const direct = group.items.length === 1 || normalize(first.name) === q ||
      (normalize(group.name) !== q && first.synonyms.some(s => normalize(s) === q));
    return { ...group, direct };
  });
};

export const suggestionHref = ({ direct, items, name }: CatalogMatch) => direct
  ? `/servicos/${items[0].slug}`
  : `/categorias/${items[0].areaSlug}?grupo=${encodeURIComponent(name)}`;
