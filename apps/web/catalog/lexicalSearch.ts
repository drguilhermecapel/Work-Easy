import { LAUNCH_AREA_SLUGS } from './prose.mjs';
import type { Occupation } from './types';

// Plan SC-02: a search that understands lay phrases ("minha pia está vazando", "limpar a casa", "eletrecista")
// on the device, without a server and without AI. Words are folded (case and accents), Portuguese stopwords
// are dropped and every word is matched against an inverted index of the catalog, built on the first search:
// the occupation name weighs most, then the curated problem terms of catalog/intents.json, then the synonyms,
// then the family. A word matches exactly, by prefix, by stem or with one typo (two for long words); the
// occupations that cover more of the phrase come first, launch areas win close calls and a tie keeps the
// catalog order, never the alphabet. The base is the token overlap of supabase/functions/_shared/assist.ts.
//
// This module and intents.json are loaded on demand (catalog/lexicalLoader.ts), so neither weighs on the
// first load; scripts/check-bundle-size.mjs measures them apart, in the `busca` group.

export interface IntentsData {
  /** Occupation slug -> the words a person uses for the problem; a phrase counts only when all its words are typed. */
  problems: Record<string, string[]>;
  /** Words that mean a ride, not a service (táxi, uber, corrida...). */
  transport: string[];
  /** Words that may come with a transport word and still mean a ride ("chamar um uber agora"). */
  rideWords: string[];
  /** Services shown first when two results are otherwise level. */
  featured: string[];
}

export interface LexicalEngine {
  /** Occupations that match the phrase, best first, at most `limit`. */
  rank: (query: string, limit?: number) => Occupation[];
  /** True when the best result explains most of the words typed: below that, the screen may ask for a second opinion. */
  isSure: (query: string) => boolean;
  /** True when the phrase asks for a ride (only transport words): the screen offers the shortcut to /corridas. */
  isRide: (query: string) => boolean;
}

const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'num', 'numa', 'para', 'pra', 'pro', 'pras', 'pros', 'por', 'pelo', 'pela', 'com', 'sem', 'e', 'ou', 'que', 'se',
  'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus', 'suas', 'esta', 'estao', 'estou', 'ta', 'to', 'tao',
  'ficou', 'fica', 'preciso', 'precisa', 'precisando', 'precisamos', 'quero', 'queria', 'queremos', 'gostaria',
  'alguem', 'pessoa', 'servico', 'servicos', 'fazer', 'faz', 'me', 'eu', 'voce', 'vc', 'isso', 'esse', 'essa',
  'este', 'aqui', 'ai', 'la', 'ja', 'nao', 'nem', 'muito', 'muita', 'mais', 'bem', 'hoje', 'amanha', 'tem', 'ter',
  'ha', 'onde', 'quem', 'como', 'qual', 'quais', 'procuro', 'procurando', 'busco', 'buscando', 'contratar', 'indica',
  'favor', 'ola', 'oi', 'bom', 'boa', 'dia', 'tarde', 'noite', 'obrigado', 'obrigada', 'ate', 'todo', 'toda',
  'tudo', 'so', 'mas', 'tambem', 'dele', 'dela', 'ele', 'ela', 'deu', 'dar', 'da', 'pode', 'consegue', 'urgente',
  'ajuda', 'ajudar', 'perto', 'mim', 'sobre', 'quando', 'apos', 'depois', 'antes', 'ainda', 'sempre', 'vez', 'toda',
]);

/** "casa" is a stopword ("pintar a casa" is about painting) unless the phrase is about cleaning it. */
const CLEANING_VERBS = /^(limp|faxin|arrum|lav|organiz|higien)/;

/** Lower case, no accents, only letters and digits separated by single spaces. */
export const foldText = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const words = (text: string): string[] => {
  const folded = foldText(text);
  return folded ? folded.split(' ') : [];
};

/** The meaningful words of a phrase typed by a person. */
export const queryTokens = (text: string): string[] => {
  const all = words(text);
  const cleaning = all.some(word => CLEANING_VERBS.test(word));
  return all.filter(word => (word === 'casa' ? cleaning : word.length > 1 && !STOPWORDS.has(word)));
};

/** The words of a catalog field (name, synonym, family, problem term). "casa" stays: "limpeza de casa". */
const fieldTokens = (text: string): string[] =>
  words(text).filter(word => word === 'casa' || (word.length > 1 && !STOPWORDS.has(word)));

const SUFFIXES = ['amentos', 'imentos', 'amento', 'imento', 'mento', 'acoes', 'icoes', 'acao', 'icao', 'adores',
  'adoras', 'ador', 'adora', 'edor', 'idor', 'eiras', 'eiros', 'eira', 'eiro', 'istas', 'ista', 'ando', 'endo',
  'indo', 'adas', 'ados', 'idas', 'idos', 'ada', 'ado', 'ida', 'ido', 'eza', 'ura', 'oes', 'cao', 'ar', 'er', 'ir',
  'ou', 'iu', 'eu', 'or', 'as', 'os', 'es', 'a', 'o', 'e', 's'];

/** A light Portuguese stem: the longest known ending comes off if at least four letters stay ("pintar", "pintor" -> "pint"). */
export const stem = (word: string): string => {
  for (const suffix of SUFFIXES) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 4) return word.slice(0, -suffix.length);
  }
  return word;
};

/** Damerau-Levenshtein distance (optimal string alignment), giving up as soon as it passes `max`. */
export const editDistance = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = new Array<number>(b.length + 1).fill(0);
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, before[j - 2] + 1);
      current[j] = value;
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
    before = previous;
    previous = current;
  }
  return previous[b.length];
};

/** Typos tolerated in a word: none below 4 letters, one up to 7, two from 8. */
const typoBudget = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

const FIELD = { name: 10, intent: 8, synonym: 6, family: 3 } as const;
type Field = keyof typeof FIELD;
const KIND = { exact: 1, prefix: 0.8, stem: 0.7, typo: 0.55 } as const;

const LAUNCH = new Set<string>(LAUNCH_AREA_SLUGS);
/** Launch areas win close calls (plan SC-02): a small boost, not enough to pass a clearly better match. */
const LAUNCH_BOOST = 1.12;
/** Results far below the best one are noise for a lay phrase. */
const RELATIVE_FLOOR = 0.3;
const MAX_RESULTS = 40;
/** Share of the meaningful words the best result has to explain for the search to be sure (plan SC-13). */
const SURE_COVERAGE = 0.6;

interface Phrase { occupation: number; tokens: string[]; weight: number }

interface Index {
  postings: Map<string, Map<number, number>>;
  vocabulary: string[];
  stems: Map<string, string[]>;
  idf: Map<string, number>;
  phrases: Phrase[];
  names: string[];
  synonyms: Set<string>[];
}

const buildIndex = (occupations: Occupation[], intents: IntentsData): Index => {
  const postings = new Map<string, Map<number, number>>();
  const phrases: Phrase[] = [];
  const add = (token: string, occupation: number, weight: number) => {
    let list = postings.get(token);
    if (!list) postings.set(token, (list = new Map()));
    if ((list.get(occupation) ?? 0) < weight) list.set(occupation, weight);
  };
  const addText = (text: string, occupation: number, field: Field) => {
    const tokens = fieldTokens(text);
    // A problem phrase ("chuveiro queimou") counts only whole; its words alone say too little
    if (field === 'intent' && tokens.length > 1) {
      phrases.push({ occupation, tokens, weight: FIELD.intent });
      return;
    }
    for (const token of tokens) add(token, occupation, FIELD[field]);
    if (tokens.length > 1 && field !== 'family') phrases.push({ occupation, tokens, weight: FIELD[field] / 2 });
  };

  const bySlug = new Map(occupations.map((occupation, index) => [occupation.slug, index]));
  occupations.forEach((occupation, index) => {
    addText(occupation.name, index, 'name');
    for (const synonym of occupation.synonyms) addText(synonym, index, 'synonym');
    addText(occupation.family, index, 'family');
  });
  for (const [slug, terms] of Object.entries(intents.problems)) {
    const index = bySlug.get(slug);
    if (index === undefined) continue;
    for (const term of terms) addText(term, index, 'intent');
  }

  const vocabulary = [...postings.keys()];
  const stems = new Map<string, string[]>();
  for (const token of vocabulary) {
    const key = stem(token);
    if (key.length < 4) continue;
    const list = stems.get(key);
    if (list) list.push(token);
    else stems.set(key, [token]);
  }
  const total = occupations.length;
  const idf = new Map(vocabulary.map(token => [token, Math.log(1 + total / postings.get(token)!.size)]));
  return {
    postings,
    vocabulary,
    stems,
    idf,
    phrases,
    names: occupations.map(occupation => fieldTokens(occupation.name).join(' ')),
    synonyms: occupations.map(occupation => new Set(occupation.synonyms.map(synonym => fieldTokens(synonym).join(' ')))),
  };
};

/** The catalog words a typed word stands for, with how close each one is. */
const expand = (index: Index, word: string): Map<string, number> => {
  const found = new Map<string, number>();
  const keep = (token: string, kind: number) => {
    if ((found.get(token) ?? 0) < kind) found.set(token, kind);
  };
  if (index.postings.has(word)) keep(word, KIND.exact);
  if (word.length >= 3) {
    for (const token of index.vocabulary) if (token.length > word.length && token.startsWith(word)) keep(token, KIND.prefix);
  }
  const key = stem(word);
  if (key.length >= 4) for (const token of index.stems.get(key) ?? []) keep(token, KIND.stem);
  // Typos only for a word that matched nothing: "eletrecista", "precizo", "encanadô" (prefix) never reach here
  const budget = typoBudget(word.length);
  if (found.size === 0 && budget > 0) {
    for (const token of index.vocabulary) {
      if (token[0] !== word[0] || token.length < 4) continue;
      if (editDistance(word, token, budget) <= budget) keep(token, KIND.typo);
    }
  }
  return found;
};

/** Builds the engine. The index is made on the first search, not when the module loads. */
export const createLexicalEngine = (occupations: Occupation[], intents: IntentsData): LexicalEngine => {
  let index: Index | undefined;
  const transport = new Set(intents.transport.map(foldText));
  const rideWords = new Set(intents.rideWords.map(foldText));
  const featured = new Set(intents.featured);

  const NOTHING = { items: [] as Occupation[], coverage: 0 };
  const search = (query: string, limit: number): typeof NOTHING => {
    const tokens = [...new Set(queryTokens(query))];
    if (tokens.length === 0) return NOTHING;
    index ??= buildIndex(occupations, intents);
    const built = index;

    // best[occupation][token] = the best weight that token got in that occupation
    const best = new Map<number, number[]>();
    const matchedKind: Map<string, number>[] = [];
    let meaningful = 0;
    tokens.forEach((token, position) => {
      const expanded = expand(built, token);
      matchedKind[position] = expanded;
      if (expanded.size > 0) meaningful++;
      for (const [catalogToken, kind] of expanded) {
        const idf = built.idf.get(catalogToken) ?? 0;
        for (const [occupation, field] of built.postings.get(catalogToken)!) {
          const weight = field * kind * idf;
          let row = best.get(occupation);
          if (!row) best.set(occupation, (row = new Array<number>(tokens.length).fill(0)));
          if (row[position] < weight) row[position] = weight;
        }
      }
    });
    if (meaningful === 0) return NOTHING;

    // Multi-word terms: a problem phrase ("cano estourou") or a name or synonym typed whole. Each word it covers
    // counts at least with the phrase's weight, and the longest phrase found adds a bonus once.
    const phraseBonus = new Map<number, number>();
    for (const phrase of built.phrases) {
      const positions = phrase.tokens.map(word => tokens.findIndex((_, position) => {
        const kind = matchedKind[position].get(word);
        return kind !== undefined && kind >= KIND.stem;
      }));
      if (positions.some(position => position < 0)) continue;
      let row = best.get(phrase.occupation);
      if (!row) best.set(phrase.occupation, (row = new Array<number>(tokens.length).fill(0)));
      for (const position of positions) {
        const idf = Math.max(...[...matchedKind[position].keys()].map(token => built.idf.get(token) ?? 0));
        row[position] = Math.max(row[position], phrase.weight * idf);
      }
      const bonus = phrase.weight * phrase.tokens.length;
      if ((phraseBonus.get(phrase.occupation) ?? 0) < bonus) phraseBonus.set(phrase.occupation, bonus);
    }

    const typed = tokens.join(' ');
    const scored = [...best].map(([occupation, row]) => {
      const covered = row.filter(weight => weight > 0).length;
      const coverage = covered / meaningful;
      let score = (row.reduce((sum, weight) => sum + weight, 0) + (phraseBonus.get(occupation) ?? 0)) * coverage * coverage;
      if (built.names[occupation] === typed) score *= 2;
      else if (built.synonyms[occupation].has(typed)) score *= 1.5;
      const item = occupations[occupation];
      if (LAUNCH.has(item.areaSlug)) score *= LAUNCH_BOOST;
      return { occupation, score, covered, featured: featured.has(item.slug) };
    });
    // Score, then featured, then the catalog order: never the alphabet
    scored.sort((a, b) => b.score - a.score || Number(b.featured) - Number(a.featured) || a.occupation - b.occupation);
    const top = scored[0]?.score ?? 0;
    const items = scored
      .filter(entry => entry.score >= top * RELATIVE_FLOOR)
      .slice(0, Math.min(limit, MAX_RESULTS))
      .map(entry => occupations[entry.occupation]);
    // Over all the words typed, the ones the catalog does not know included
    return { items, coverage: (scored[0]?.covered ?? 0) / tokens.length };
  };
  const rank = (query: string, limit = MAX_RESULTS): Occupation[] => search(query, limit).items;
  const isSure = (query: string): boolean => search(query, 1).coverage >= SURE_COVERAGE;

  const isRide = (query: string): boolean => {
    const all = words(query).filter(word => !STOPWORDS.has(word));
    const joined = ` ${all.join(' ')} `;
    const hasTransport = [...transport].some(term => joined.includes(` ${term} `));
    if (!hasTransport) return false;
    const transportWords = new Set([...transport].flatMap(term => term.split(' ')));
    return all.every(word => transportWords.has(word) || rideWords.has(word));
  };

  return { rank, isSure, isRide };
};
