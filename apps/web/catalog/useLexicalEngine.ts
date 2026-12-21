import { lazy, useCallback, useState } from 'react';
import type { Journey } from '../config/features';
import { useJourney } from '../lib/useJourney';
import { loadLexicalEngine, loadedLexicalEngine } from './lexicalLoader';
import type { LexicalEngine } from './lexicalSearch';

/**
 * The ride shortcut and the exits of a search with no result (components/catalog/SearchFallback.tsx): one chunk,
 * asked for only while the switch is on. Declared once here so the pages that search share it.
 */
export const SearchExits = lazy(() => import('../components/catalog/SearchFallback'));

export interface LexicalSearchState {
  /** The journey's switch (ui_journeys) is on for this device: the new search and its exits are shown. */
  on: boolean;
  /** The engine, once loaded and only while the switch is on; until then searchCatalog uses the old engine. */
  engine: LexicalEngine | undefined;
  /** True while the engine is being fetched. */
  loading: boolean;
  /** Call on the first focus of the field (and when a page opens with a query): fetches the engine once. */
  prime: () => void;
}

/** The lexical search of plan SC-02, behind the per-journey switch. With the switch off nothing is fetched. */
export const useLexicalEngine = (journey: Journey): LexicalSearchState => {
  const { isNew } = useJourney(journey);
  const [engine, setEngine] = useState<LexicalEngine | undefined>(loadedLexicalEngine);
  const [loading, setLoading] = useState(false);
  const prime = useCallback(() => {
    if (!isNew) return;
    const known = loadedLexicalEngine();
    if (known) {
      setEngine(known);
      return;
    }
    setLoading(true);
    loadLexicalEngine().then(
      loaded => {
        setEngine(loaded);
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [isNew]);
  return { on: isNew, engine: isNew ? engine : undefined, loading: isNew && loading, prime };
};
