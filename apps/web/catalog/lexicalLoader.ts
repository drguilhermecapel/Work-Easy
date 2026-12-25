import type { LexicalEngine } from './lexicalSearch';

// Plan SC-02: the lexical engine and its curated terms (catalog/intents.json) come in two chunks of their own, never
// on the first load. The catalogue comes with them, asked for here and not imported: the Home draws its question
// without waiting for it (DD237). Once loaded the search works offline.

let ready: LexicalEngine | undefined;
let pending: Promise<LexicalEngine> | undefined;

/** The engine, when it is already loaded. */
export const loadedLexicalEngine = (): LexicalEngine | undefined => ready;

/** Loads the engine once. A failed load (offline, a deploy in the middle) is forgotten: the next ask tries again. */
export const loadLexicalEngine = (): Promise<LexicalEngine> => {
  if (!pending) {
    const promise = Promise.all([import('./index'), import('./lexicalSearch'), import('./intents.json')])
      .then(([catalog, engine, intents]) => {
        ready = engine.createLexicalEngine(catalog.OCCUPATIONS, intents.default);
        return ready;
      });
    promise.catch(() => {
      pending = undefined;
    });
    pending = promise;
  }
  return pending;
};
