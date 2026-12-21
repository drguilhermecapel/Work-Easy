import { OCCUPATIONS } from './index';
import { groupFamilies, type Family } from './groups.mjs';
import type { Occupation } from './types';
import type { LexicalEngine } from './lexicalSearch';
import { normalize, searchOccupations } from '../utils/search';

export interface CatalogMatch extends Family<Occupation> {
  /** An exact term or single result can open a service without an extra step. */
  direct: boolean;
}

/**
 * Apply the limit to groups, never cut off the choices inside a group. With `engine` (plan SC-02, loaded when the
 * client journey's switch is on) a lay phrase is understood; without it, or when it finds nothing (a word still
 * being typed, two letters), the old name and synonym search answers.
 */
export const searchCatalog = (query: string, limit: number, engine?: LexicalEngine): CatalogMatch[] => {
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  const lexical = engine?.rank(query) ?? [];
  const ranked = lexical.length > 0 ? lexical : searchOccupations(OCCUPATIONS, query, OCCUPATIONS.length);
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
