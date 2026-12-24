import { MAX_CANDIDATES, type OccupationCandidate, rankOccupations } from './assist.ts';
import { INTENT_TERMS } from './intents.ts';

/**
 * What the model may choose from (plan SC-13): the best matches by words, with the same problem terms the search on
 * the device knows, and then the everyday services of that list. The assistant is asked exactly when words did not
 * settle it, so a list made of words alone would often be empty.
 */
export function requestCandidates(text: string, catalog: OccupationCandidate[]): OccupationCandidate[] {
  const known = catalog.map(occupation => {
    const terms = Object.hasOwn(INTENT_TERMS, occupation.slug) ? INTENT_TERMS[occupation.slug] : [];
    return terms.length ? { ...occupation, synonyms: [...(occupation.synonyms ?? []), ...terms] } : occupation;
  });
  const ranked = rankOccupations(text, known, MAX_CANDIDATES);
  const taken = new Set(ranked.map(occupation => occupation.slug));
  return [...ranked, ...catalog.filter(occupation => Object.hasOwn(INTENT_TERMS, occupation.slug) && !taken.has(occupation.slug))]
    .map(({ slug, name }) => ({ slug, name }));
}
