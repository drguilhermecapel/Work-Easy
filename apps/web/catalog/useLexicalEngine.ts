import { createElement, useCallback, useState } from 'react';
import type { Journey } from '../config/features';
import { busca } from '../copy/cliente/busca';
import { lazyPiece } from '../lib/lazyPiece';
import { useJourney } from '../lib/useJourney';
import { loadLexicalEngine, loadedLexicalEngine } from './lexicalLoader';
import type { LexicalEngine } from './lexicalSearch';

/**
 * The ride shortcut and the exits of a search with no result (components/catalog/SearchFallback.tsx): one chunk,
 * asked for only while the switch is on. Declared once here so the pages that search share it.
 */
export const SearchExits = lazyPiece(
  () => import('../components/catalog/SearchFallback'),
  // Without that file, at least the answer: silence would look like a search still going on
  ({ query, ride, work, empty }) =>
    empty && !ride && !work ? createElement('p', { role: 'status', className: 'text-base font-semibold text-gray-800' }, busca.empty.title(query.trim())) : null,
);

export interface LexicalSearchState {
  /** The journey's switch (ui_journeys) is on for this device: the new search and its exits are shown. */
  on: boolean;
  /** The engine, once loaded and only while the switch is on; until then searchCatalog uses the old engine. */
  engine: LexicalEngine | undefined;
  /** True while the engine is being fetched. */
  loading: boolean;
  /** The engine is still to come: being fetched or not asked for yet. False once it failed: then the old search answers. */
  waiting: boolean;
  /** It did not arrive, also while it is asked for again: "não achamos" would not be true. */
  failed: boolean;
  /** Call on the first focus of the field (and when a page opens with a query): fetches the engine once. */
  prime: () => void;
}

/** The lexical search of plan SC-02, behind the per-journey switch. With the switch off nothing is fetched. */
export const useLexicalEngine = (journey: Journey): LexicalSearchState => {
  const { isNew } = useJourney(journey);
  const [engine, setEngine] = useState<LexicalEngine | undefined>(loadedLexicalEngine);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const prime = useCallback(() => {
    if (!isNew) return;
    const known = loadedLexicalEngine();
    if (known) {
      setEngine(known);
      return;
    }
    setLoading(true);
    loadLexicalEngine()
      .then(setEngine, () => setFailed(true))
      .finally(() => setLoading(false));
  }, [isNew]);
  return {
    on: isNew,
    engine: isNew ? engine : undefined,
    loading: isNew && loading,
    waiting: isNew && !engine && (loading || !failed),
    failed: isNew && !engine && failed,
    prime,
  };
};
