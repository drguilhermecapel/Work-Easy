import { LAUNCH_AREA_SLUGS } from './prose.mjs';
import { RIDE_DRIVERS } from './rideDrivers.mjs';
import type { Occupation } from './types';

// Plan SC-02: a search that understands lay phrases ("minha pia está vazando", "limpar a casa", "eletrecista")
// on the device, without a server and without AI. Words are folded (case and accents), Portuguese stopwords
// are dropped and every word is matched against an inverted index of the catalog, built on the first search:
// a name typed whole weighs most, then the everyday words of catalog/intents.json, then a word of a name, then the
// synonyms, then the family. A word matches exactly, by prefix, by stem or with one typo (two for long words); the
// occupations that cover more of the phrase come first, launch areas win close calls and a tie keeps the
// catalog order, never the alphabet. The base is the token overlap of supabase/functions/_shared/assist.ts.
//
// This module and intents.json are loaded on demand (catalog/lexicalLoader.ts), so neither weighs on the
// first load; scripts/check-bundle-size.mjs measures them apart, in the `busca` group.

export interface IntentsData {
  /** Occupation slug -> the words a person uses for the problem; a phrase counts only when all its words are typed. */
  problems: Record<string, string[]>;
  /** Spellings of little schooling too far from the right one for the typo budget ("fachina", "ropa"), and the right one. */
  spellings: Record<string, string>;
  /** What asks for a ride, not a service ("taxi", "ir hospital"); a phrase counts only when all its words are typed. */
  transport: string[];
  /** Words that may come with those and still mean a ride ("chamar um uber agora"). */
  rideWords: string[];
  /** Services shown first when two results are otherwise level. */
  featured: string[];
}

export interface LexicalEngine {
  /** Occupations that match the phrase, best first, at most `limit`. */
  rank: (query: string, limit?: number) => Occupation[];
  /** The same for who needs the service. When the phrase asks for a ride, that is the answer: with it come only the nearest services, if they are about most of the words too. */
  services: (query: string) => Occupation[];
  /** True when the best result explains most of the words typed: below that, the screen may ask for a second opinion. */
  isSure: (query: string) => boolean;
  /** True when the phrase asks for a ride (only transport words): the screen offers the shortcut to /corridas. */
  isRide: (query: string) => boolean;
  /** True when it is said by who wants to work ("emprego", "sou diarista"): the screen offers the work door, not services to hire. */
  isWork: (query: string) => boolean;
  /** False while only the beginning was typed ("preciso de uma"): too early to say that nothing was found. */
  saysWhat: (query: string) => boolean;
  /** The service of a slug, for the screen that draws before the catalogue arrives (the Home). */
  find: (slug: string) => Occupation | undefined;
}

const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'ao', 'aos', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'num', 'numa', 'para', 'pra', 'pro', 'pras', 'pros', 'por', 'pelo', 'pela', 'com', 'sem', 'e', 'ou', 'que', 'se',
  'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus', 'suas', 'esta', 'estao', 'estou', 'ta', 'to', 'tao',
  'ficou', 'fica', 'preciso', 'precisa', 'precisando', 'precisamos', 'quero', 'queria', 'queremos', 'gostaria',
  'alguem', 'pessoa', 'servico', 'servicos', 'fazer', 'faz', 'faco', 'fasso', 'me', 'eu', 'voce', 'vc', 'isso', 'esse', 'essa',
  'este', 'aqui', 'ai', 'la', 'ja', 'nao', 'nem', 'muito', 'muita', 'mais', 'bem', 'hoje', 'amanha', 'tem', 'ter',
  'ha', 'onde', 'quem', 'como', 'qual', 'quais', 'procuro', 'procurando', 'busco', 'buscando', 'contratar', 'indica',
  'favor', 'ola', 'oi', 'bom', 'boa', 'dia', 'tarde', 'noite', 'obrigado', 'obrigada', 'ate', 'todo', 'toda',
  'tudo', 'so', 'mas', 'tambem', 'dele', 'dela', 'ele', 'ela', 'deu', 'dar', 'da', 'pode', 'consegue', 'urgente',
  'ajuda', 'ajudar', 'perto', 'mim', 'sobre', 'quando', 'apos', 'depois', 'antes', 'ainda', 'sempre', 'vez', 'ser',
  'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo', 'bico',
]);

/** "casa" is a stopword ("pintar a casa" is about painting) unless the phrase is about cleaning it, or says nothing else. */
const CLEANING_VERBS = /^(limp|faxin|arrum|lav|organiz|higien)/;

/**
 * In too many phrases and names ("mãe de santo", "Adaptação de casa") to say, by themselves, what is wanted. They count
 * for the everyday words only, and are never the start of another word ("maestro", "casamento").
 */
const COMMON = new Set(['casa', 'mae', 'pai']);

/**
 * Who does the work says nothing about the service ("moça da limpeza", "diarista mulher"). Who it is for does
 * ("saúde da mulher"): the word stays when it comes after another one and one of these.
 */
const PERSON = new Set(['moca', 'moco', 'mulher', 'homem', 'senhora', 'senhor', 'rapaz']);
const FOR_WHOM = new Set(['de', 'da', 'do', 'para', 'pra', 'pro']);

/** How a person who works opens the phrase: only what comes after it names the service. */
const WORK_OPENER = /^(eu )?(sou|(trabalho|mexo) (com|como|de)) /;

/**
 * Who looks for work, not for a service: "emprego", "procuro vaga de diarista", "quero trabalhar", "quero ser motorista".
 * "Alguém para trabalhar em casa" and "quero ser visitada por enfermeira" hire, "trabalho de escola" is a service, and
 * "vaga de garagem" is a parking space.
 */
const WORK_SOUGHT = [
  /\b(empregos?|desempregad[oa]|renda extra|ganhar dinheiro)\b/,
  /^((eu|quero|queria|preciso|gostaria|onde|posso|de) )*trabalhar( (com|como|de|em|no|na|aqui|hoje|agora) |$)/,
  /^((eu|quero|queria|preciso|procuro|procurando|busco|buscando|estou|to|de|um|algum) )*(trabalho|trampo|bico)$/,
  /^((eu|quero|queria|preciso|procuro|procurando|busco|buscando|tem|de|uma?|alguma) )*vagas?( (de|para|pra|como) (?!garagem|carro|moto|estacionamento|creche|escola|hospital)|$)/,
  /^(eu )?(quero|queria|gostaria de) (dirigir\b|ser (?!atendid|(visit|orient|examin|avali|consult|acompanh|cuid|trat|ajud|maqui|pente|depil)ad[oa]\b))/,
];

/** What comes with the way to the rides: past the nearest ones it is noise ("motorista" is not about a mechanic). */
const WITH_RIDE = 2;

/** Lower case, no accents, only letters and digits separated by single spaces. */
export const foldText = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** "faz tudo" is a trade and "do-in" a massage, though their words alone say nothing; "sexta feira" is a day, not a fair. */
const words = (text: string): string[] => {
  const folded = foldText(text).replace(/\bfaz tudo\b/g, 'faztudo').replace(/\bdo in\b/g, 'doin').replace(/\b(segunda|terca|quarta|quinta|sexta) feira\b/g, '$1');
  return folded ? folded.split(' ') : [];
};

/** The meaningful words of a phrase typed by a person. */
export const queryTokens = (text: string): string[] => {
  const all = words(foldText(text).replace(WORK_OPENER, ''));
  // Still being typed: "ele" is not "he", it is the start of "eletricista"
  if (all.length === 1 && (all[0].length === 2 || all[0].length === 3)) return all;
  const cleaning = all.some(word => CLEANING_VERBS.test(word));
  const kept: string[] = [];
  all.forEach((word, at) => {
    if (word === 'casa' ? !cleaning : word.length < 2 || STOPWORDS.has(word)) return;
    if (PERSON.has(word) && (kept.length === 0 || !FOR_WHOM.has(all[at - 1]))) return;
    kept.push(word);
  });
  // "moça pra ajudar em casa"
  return kept.length === 0 && all.includes('casa') ? ['casa'] : kept;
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

/** Typos tolerated in a word: none up to 4 letters ("moça" became "moda"), one up to 7, two from 8. */
const typoBudget = (length: number): number => (length < 5 ? 0 : length < 8 ? 1 : 2);

/** An everyday word passes a word of a name, launch boost included: "elétrica" is the electrician before "Cerca elétrica". */
const FIELD = { name: 10, intent: 12, synonym: 6, family: 3 } as const;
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
  /** Every word of intents.json. */
  everyday: Set<string>;
  vocabulary: string[];
  stems: Map<string, string[]>;
  phrases: Phrase[];
  names: string[];
  /** The everyday words and the synonyms of each occupation, whole. */
  terms: Set<string>[];
}

const namesOf = ({ synonyms, aliases = [] }: Occupation): string[] => [...synonyms, ...aliases];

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
    // A problem phrase ("chuveiro queimou") counts only whole; its words alone say too little, but they are known
    if (field === 'intent' && tokens.length > 1) {
      phrases.push({ occupation, tokens, weight: FIELD.intent });
      for (const token of tokens) if (!postings.has(token)) postings.set(token, new Map());
      return;
    }
    for (const token of tokens) if (!COMMON.has(token) || field === 'intent') add(token, occupation, FIELD[field]);
    if (tokens.length > 1 && field !== 'family') phrases.push({ occupation, tokens, weight: FIELD[field] / 2 });
  };

  occupations.forEach((occupation, index) => {
    addText(occupation.name, index, 'name');
    for (const synonym of namesOf(occupation)) addText(synonym, index, 'synonym');
    for (const term of intents.problems[occupation.slug] ?? []) addText(term, index, 'intent');
    addText(occupation.family, index, 'family');
  });

  const vocabulary = [...postings.keys()];
  const stems = new Map<string, string[]>();
  for (const token of vocabulary) {
    const key = stem(token);
    if (key.length < 4) continue;
    const list = stems.get(key);
    if (list) list.push(token);
    else stems.set(key, [token]);
  }
  return {
    postings,
    everyday: new Set(Object.values(intents.problems).flat().flatMap(fieldTokens)),
    vocabulary,
    stems,
    phrases,
    names: occupations.map(occupation => fieldTokens(occupation.name).join(' ')),
    terms: occupations.map(occupation =>
      new Set([...namesOf(occupation), ...(intents.problems[occupation.slug] ?? [])].map(term => fieldTokens(term).join(' ')))),
  };
};

/** The catalog words a typed word stands for, with how close each one is. Two letters are the start of a word only when `alone`. */
const expand = (index: Index, word: string, alone: boolean): Map<string, number> => {
  const found = new Map<string, number>();
  const keep = (token: string, kind: number) => {
    if ((found.get(token) ?? 0) < kind) found.set(token, kind);
  };
  const services = index.postings.get(word);
  if (services) keep(word, KIND.exact);
  if (COMMON.has(word)) return found;
  // An everyday word with its own services is whole: "bolo" is not the start of "bolor", nor "pneu" of "pneumologista"
  const whole = !!services?.size && index.everyday.has(word);
  if (!whole && (word.length >= 3 || alone)) {
    for (const token of index.vocabulary) if (token.length > word.length && token.startsWith(word)) keep(token, KIND.prefix);
  }
  const key = stem(word);
  if (key.length >= 4) for (const token of index.stems.get(key) ?? []) keep(token, KIND.stem);
  // Typos only for a word that matched nothing, and only the nearest words: "dearista" is "diarista", not "dentista"
  if (found.size > 0) return found;
  let nearest = typoBudget(word.length);
  for (const token of nearest > 0 ? index.vocabulary : []) {
    if (token[0] !== word[0] || token.length < 4) continue;
    const distance = editDistance(word, token, nearest);
    if (distance > nearest) continue;
    if (distance < nearest) found.clear();
    nearest = distance;
    keep(token, KIND.typo);
  }
  return found;
};

/** Builds the engine. The index is made on the first search, not when the module loads. */
export const createLexicalEngine = (occupations: Occupation[], intents: IntentsData): LexicalEngine => {
  let index: Index | undefined;
  const rideTerms = intents.transport.map(words);
  const rideWords = new Set([...rideTerms.flat(), ...intents.rideWords.flatMap(words)]);
  const featured = new Set(intents.featured);
  // A Map: a plain object answers "constructor" too
  const spellings = new Map(Object.entries(intents.spellings));
  const spelled = (query: string): string => words(query).map(word => spellings.get(word) ?? word).join(' ');

  const NOTHING = { items: [] as Occupation[], coverage: 0 };
  const search = (query: string, limit: number): typeof NOTHING => {
    const phraseTyped = spelled(query);
    const tokens = [...new Set(queryTokens(phraseTyped))];
    if (tokens.length === 0) return NOTHING;
    index ??= buildIndex(occupations, intents);
    const built = index;

    // best[occupation][token] = the best weight that token got in that occupation
    const best = new Map<number, number[]>();
    const matchedKind: Map<string, number>[] = [];
    // How telling each word typed is: the fewer services it reaches, the more it says. One value for the word, not one
    // for each catalog word it stands for, or a rare plural in a name ("elétricas") would pass the word as it was typed.
    const telling: number[] = [];
    let meaningful = 0;
    tokens.forEach((token, position) => {
      const expanded = expand(built, token, tokens.length === 1);
      matchedKind[position] = expanded;
      if (expanded.size > 0) meaningful++;
      const reached = new Set([...expanded.keys()].flatMap(catalogToken => [...built.postings.get(catalogToken)!.keys()]));
      telling[position] = Math.log(1 + occupations.length / Math.max(1, reached.size));
      for (const [catalogToken, kind] of expanded) {
        for (const [occupation, field] of built.postings.get(catalogToken)!) {
          const weight = field * kind * telling[position];
          let row = best.get(occupation);
          if (!row) best.set(occupation, (row = new Array<number>(tokens.length).fill(0)));
          if (row[position] < weight) row[position] = weight;
        }
      }
    });
    if (meaningful === 0) return NOTHING;

    // Multi-word terms: a problem phrase ("cano estourou") or a name or synonym typed whole. Each word it covers
    // counts at least with the phrase's weight, and the longest phrase found adds a bonus once.
    // "casa" says too little to count as a word, but it is there for the phrase that needs it ("tarefa de casa").
    const phraseBonus = new Map<number, number>();
    const atHome = !tokens.includes('casa') && words(phraseTyped).includes('casa');
    for (const phrase of built.phrases) {
      const needed = atHome ? phrase.tokens.filter(word => word !== 'casa') : phrase.tokens;
      const positions = needed.map(word => tokens.findIndex((_, position) => {
        const kind = matchedKind[position].get(word);
        return kind !== undefined && kind >= KIND.stem;
      }));
      // Each word of the phrase was typed, not one word that starts two of them
      if (positions.includes(-1) || new Set(positions).size < needed.length) continue;
      let row = best.get(phrase.occupation);
      if (!row) best.set(phrase.occupation, (row = new Array<number>(tokens.length).fill(0)));
      for (const position of positions) row[position] = Math.max(row[position], phrase.weight * telling[position]);
      const bonus = phrase.weight * phrase.tokens.length;
      if ((phraseBonus.get(phrase.occupation) ?? 0) < bonus) phraseBonus.set(phrase.occupation, bonus);
    }

    const typed = tokens.join(' ');
    const scored = [...best].map(([occupation, row]) => {
      const covered = row.filter(weight => weight > 0).length;
      const coverage = covered / meaningful;
      let score = (row.reduce((sum, weight) => sum + weight, 0) + (phraseBonus.get(occupation) ?? 0)) * coverage * coverage;
      // A whole name passes any everyday word: "Marmitas" before the cook who also makes them
      if (built.names[occupation] === typed) score *= 2.5;
      else if (built.terms[occupation].has(typed)) score *= 1.5;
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
    const typed = words(spelled(query));
    // "sou motorista" and "quero ser motorista" offer rides, they do not ask for one
    if ([WORK_OPENER, ...WORK_SOUGHT].some(work => work.test(typed.join(' ')))) return false;
    return rideTerms.some(term => term.every(word => typed.includes(word)))
      && typed.every(word => STOPWORDS.has(word) || rideWords.has(word));
  };

  const isWork = (query: string): boolean => {
    const phrase = spelled(query);
    if (WORK_SOUGHT.some(sought => sought.test(phrase))) return true;
    // "trabalho de escola" is a service; "eu trabalho de pedreiro" is not
    if (!WORK_OPENER.test(phrase) || /^trabalho de /.test(phrase)) return false;
    // "sou pintor" offers a trade; "sou idosa e moro só" is about who needs one
    if (!/^(eu )?sou /.test(phrase)) return true;
    index ??= buildIndex(occupations, intents);
    const trade = queryTokens(phrase).join(' ');
    return index.names.includes(trade) || index.terms.some(terms => terms.has(trade));
  };

  const services = (query: string): Occupation[] => {
    if (isWork(query)) return [];
    // Who drives is called by the rides, never by a request (DD238)
    const found = rank(query).filter(({ slug }) => !RIDE_DRIVERS.has(slug));
    if (!isRide(query)) return found;
    return isSure(query) ? found.slice(0, WITH_RIDE) : [];
  };

  const saysWhat = (query: string): boolean => queryTokens(spelled(query)).length > 0;

  const find = (slug: string): Occupation | undefined => occupations.find(occupation => occupation.slug === slug);

  return { rank, services, isSure, isRide, isWork, saysWhat, find };
};
