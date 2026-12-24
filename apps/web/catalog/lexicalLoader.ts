import { OCCUPATIONS } from './index';
import type { LexicalEngine } from './lexicalSearch';

// Plan SC-02: the lexical engine and its curated terms (catalog/intents.json) come in two chunks of their own,
// asked for on the first focus of a search field, never on the first load. Once loaded the search works offline.

let ready: LexicalEngine | undefined;
let pending: Promise<LexicalEngine> | undefined;

/** The engine, when it is already loaded. */
export const loadedLexicalEngine = (): LexicalEngine | undefined => ready;

/** Loads the engine once. A failed load (offline, a deploy in the middle) is forgotten: the next ask tries again. */
export const loadLexicalEngine = (): Promise<LexicalEngine> => {
  if (!pending) {
    const promise = Promise.all([import('./lexicalSearch'), import('./intents.json')]).then(([engine, intents]) => {
      ready = engine.createLexicalEngine(OCCUPATIONS, intents.default);
      return ready;
    });
    promise.catch(() => {
      pending = undefined;
    });
    pending = promise;
  }
  return pending;
};
