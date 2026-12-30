// IA-03.1. Run from apps/web with Node >=22. The cases are synthetic and have no provider data.
import { readFileSync } from 'node:fs';
import { normalize, searchOccupations } from '../utils/search.ts';
import { rankOccupations, tokens } from '../supabase/functions/_shared/assist.ts';
import type { Occupation } from '../catalog/types.ts';
import { createLexicalEngine, type IntentsData } from '../catalog/lexicalSearch.ts';
import { contextCases, initialCases, intentCases, lessonCases, qaCases, validationCases } from './occupation-search-validation.ts';

const catalog = JSON.parse(readFileSync(new URL('../catalog/areas.json', import.meta.url), 'utf8')) as {
  areas: { slug: string; occupations: (Omit<Occupation, 'areaSlug'> & { active?: boolean; into?: string })[] }[];
};
// As catalog/index.ts does: a service merged into a main one (DD253) lends it its names
const merged = catalog.areas.flatMap(area => area.occupations).filter(occupation => occupation.into);
const occupations = catalog.areas.flatMap(area => area.occupations
  .filter(occupation => occupation.active !== false).map(occupation => ({
    ...occupation,
    areaSlug: area.slug,
    aliases: merged.filter(other => other.into === occupation.slug).flatMap(other => [other.name, ...other.synonyms]),
  })));
// SC-02: the lexical engine the web search uses when the client journey's switch is on
const intents = JSON.parse(readFileSync(new URL('../catalog/intents.json', import.meta.url), 'utf8')) as IntentsData;
const lexicalEngine = createLexicalEngine(occupations, intents);

const [sample = 'initial', ...extraArgs] = process.argv.slice(2);
const samples = { initial: initialCases, qa: qaCases, validation: validationCases, intent: intentCases, context: contextCases, lessons: lessonCases };
if (extraArgs.length || !Object.hasOwn(samples, sample)) {
  throw new Error(`Escolha o conjunto de consultas entre ${Object.keys(samples).join(', ')}.`);
}
const mainOf = new Map(merged.map(occupation => [occupation.slug, occupation.into!]));
const cases = samples[sample as keyof typeof samples].map(item => ({ ...item, expected: item.expected.map(slug => mainOf.get(slug) ?? slug) }));

const knownSlugs = new Set(occupations.map(occupation => occupation.slug));
for (const item of cases) {
  if (item.expected.some(slug => !knownSlugs.has(slug))) {
    throw new Error(`O caso ${item.id} referencia uma ocupação fora do catálogo.`);
  }
}

const phraseIndex = occupations.map(occupation => ({
  occupation,
  phrases: [occupation.name, ...occupation.synonyms, ...occupation.aliases].map(tokens)
    .filter(words => new Set(words).size >= 2)
    .map(words => ({ words: [...new Set(words)], text: ` ${words.join(' ')} ` })),
}));

function findCatalogPhrases(terms: string[], contiguous: boolean): string[] {
  const query = ` ${terms.join(' ')} `;
  const queryTerms = new Set(terms);
  return phraseIndex.flatMap(({ occupation, phrases }) => {
    const score = phrases.reduce((best, phrase) => {
      const matches = contiguous ? query.includes(phrase.text) : phrase.words.every(word => queryTerms.has(word));
      return matches ? Math.max(best, phrase.words.length) : best;
    }, 0);
    return score > 0 ? [{ occupation, score }] : [];
  }).sort((a, b) => b.score - a.score || a.occupation.name.localeCompare(b.occupation.name, 'pt-BR'))
    .slice(0, 8)
    .map(({ occupation }) => occupation.slug);
}

// Offline hypothesis: two distinct exact terms from the same phrase, with at
// most one absent. Prefer more hits, then higher coverage. Abstain on ties.
function findSupportedPhrase(terms: string[]): string[] {
  const queryTerms = new Set(terms);
  const matches = phraseIndex.flatMap(({ occupation, phrases }) => {
    let best = 0;
    for (const { words } of phrases) {
      const hits = words.filter(word => queryTerms.has(word)).length;
      if (hits >= 2 && words.length - hits <= 1) {
        best = Math.max(best, hits + (hits === words.length ? 0.5 : 0));
      }
    }
    return best > 0 ? [{ slug: occupation.slug, score: best }] : [];
  }).sort((a, b) => b.score - a.score);
  const [best, runnerUp] = matches;
  return best && best.score !== runnerUp?.score ? [best.slug] : [];
}

const supportAction = /\b(?:cancelar|cancele|cancelamento|desmarcar|desmarque|remarcar|reagendar)\s+(?:(?:o|a|do|da|meu|minha|nosso|nossa)\s+)?(?:pedido|atendimento|agendamento|reserva|servico)\b/;
const negatedSupportAction = /\bnao\s+(?:(?:quero|vou|pretendo|preciso)\s+)?(?:cancelar|desmarcar|remarcar|reagendar)\b/;
const serviceAction = /\b(?:ajustar|colocar|consertar|cortar|desmontar|fazer|instalar|lavar|limpar|montar|pendurar|pintar|plantar|podar|remover|reparar|retocar|tirar|trocar)\b/;
const refersToSameObject = /^\s*(?:(?:um|uma|o|a)\s+)?(?:novo|nova|outro|outra|mesmo|mesma|isso|isto)\b/;

// Diagnostic only. Distinct actions with disjoint shortlists are evidence to
// ask for clarification. They can still be parts of a single service.
function inspectIntent(text: string): 'atendimento existente' | 'ações distintas' | null {
  const normalized = normalize(text);
  const sentences = normalized.split(/[,.!?;:\n]+/);
  if (sentences.some(sentence => supportAction.test(sentence) && !negatedSupportAction.test(sentence))) {
    return 'atendimento existente';
  }
  const clauses = sentences.flatMap(sentence => sentence.split(/\b(?:e|ou|tambem|alem de)\b/));
  const candidates = clauses.flatMap(clause => {
    const action = serviceAction.exec(clause);
    if (!action || /\bnao\s*$/.test(clause)) return [];
    const object = clause.slice(action.index + action[0].length);
    if (refersToSameObject.test(object) || !tokens(object).length) return [];
    const slugs = rankOccupations(clause, occupations, 3).map(occupation => occupation.slug);
    return slugs.length ? [new Set(slugs)] : [];
  });
  return candidates.some((first, index) =>
    candidates.slice(index + 1).some(second => [...second].every(slug => !first.has(slug))),
  ) ? 'ações distintas' : null;
}

const shortObjects = new Set(['ar', 'pc', 'po', 'tv']);
const lexicalForms: Record<string, string> = {
  calhas: 'calha', consertar: 'conserto', instalar: 'instalacao', instala: 'instalacao',
  limpar: 'limpeza', montar: 'montagem', poeira: 'po', televisao: 'tv', televisor: 'tv', tomadas: 'tomada',
};

function focusedTerms(text: string): string[] {
  return [...new Set(normalize(text).split(/[^a-z0-9]+/)
    .map(word => Object.hasOwn(lexicalForms, word) ? lexicalForms[word] : word)
    .filter(word => shortObjects.has(word) || tokens(word).length > 0))];
}

const focusedIndex = occupations.map(occupation => ({
  slug: occupation.slug,
  name: focusedTerms(occupation.name),
  phrases: [occupation.name, ...occupation.synonyms, ...occupation.aliases].map(focusedTerms).filter(words => words.length >= 2),
}));
const explicitRequest = /(?:^|[,.!?;:\n]|\be\b)\s*(?:preciso|quero|queria|gostaria)\s+/g;
const previouslyBooked = /\b(?:cancelar|cancele|desmarcar|desmarque|remarcar|reagendar)\b[^,.!?;:\n]*\bque\s+(?:eu\s+)?(?:agendei|marquei|contratei|reservei|pedi)\b/;
const undecidedChoice = /\b(?:ainda\s+(?:estou\s+)?(?:decidindo|vendo|pensando)|estou\s+em\s+duvida)\b/;
const productOnly = /\b(?:so|apenas|somente)\s+(?:o|a)\s+(?:produto|peca|equipamento)\b|\bsem\s+(?:instalacao|montagem|servico)\b/;

function inspectFocusedIntent(text: string): 'atendimento existente' | 'decisão em aberto' | 'compra de produto' | null {
  const normalized = normalize(text);
  if (previouslyBooked.test(normalized) && !negatedSupportAction.test(normalized)) return 'atendimento existente';
  if (/\bou\b/.test(normalized) && undecidedChoice.test(normalized)) return 'decisão em aberto';
  if (/\b(?:comprar|adquirir)\b/.test(normalized) && productOnly.test(normalized)) return 'compra de produto';
  return null;
}

// Compare the last explicit request when it has its own evidence, then break
// equal phrase scores by overlap with the catalog name. Exact ties abstain.
function findFocusedOccupation(text: string): string[] {
  const normalized = normalize(text);
  const last = [...normalized.matchAll(explicitRequest)].at(-1);
  const request = last ? normalized.slice(last.index + last[0].length) : normalized;
  const requestTerms = focusedTerms(request);
  const query = new Set(requestTerms.length >= 2 ? requestTerms : focusedTerms(normalized));
  const matches = focusedIndex.flatMap(({ slug, name, phrases }) => {
    let phraseScore = 0;
    for (const words of phrases) {
      const hits = words.filter(word => query.has(word)).length;
      if (hits >= 2 && words.length - hits <= 1) {
        phraseScore = Math.max(phraseScore, hits + (hits === words.length ? 0.5 : 0));
      }
    }
    const nameHits = name.filter(word => query.has(word)).length;
    return phraseScore > 0 ? [{ slug, phraseScore, nameHits }] : [];
  }).sort((a, b) => b.phraseScore - a.phraseScore || b.nameHits - a.nameHits);
  const [best, next] = matches;
  if (!best || (best.phraseScore === next?.phraseScore && best.nameHits === next.nameHits)) return [];
  return [best.slug];
}

const lessonTopics = occupations.filter(occupation => occupation.areaSlug === 'aulas').flatMap(occupation => {
  const name = /^aulas de (.+)/.exec(normalize(occupation.name))?.[1];
  if (!name) return [];
  const topics = name.split(/[,:]|\s+e\s+/).map(topic => topic.replace(/\s*\([^)]*\)/g, '').trim()).filter(Boolean);
  return [{ slug: occupation.slug, topics }];
});
const privateLesson = /\b(?:aulas? particular(?:es)?|professor(?:a)? particular)\b/g;
const subjectConnectors = ['de', 'em', 'aprender', 'estudar', 'praticar', 'entre'];

// Refine only the generic private-teacher suggestion, using topics written in
// the lesson names and an explicit link from the request to the topic.
function refinePrivateLesson(text: string, fallback: string[]): string[] {
  if (fallback[0] !== 'professor-particular') return fallback;
  const normalized = normalize(text);
  const lesson = [...normalized.matchAll(privateLesson)].at(-1);
  if (!lesson) return fallback;
  const clause = normalized.slice(lesson.index + lesson[0].length).trimStart().replace(/^,\s*/, '').split(/[,.!?;:\n]/, 1)[0];
  const padded = ` ${clause.replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const matches = lessonTopics.filter(({ topics }) =>
    topics.some(topic => subjectConnectors.some(connector => padded.includes(` ${connector} ${topic} `))),
  );
  if (!matches.length) return fallback;
  if (matches.length > 1) return [];
  const [matched] = matches;
  const alternative = lessonTopics.some(({ slug, topics }) => slug !== matched.slug &&
    topics.some(topic => padded.includes(` ou ${topic} `) || padded.includes(` e ${topic} `)));
  return alternative ? [] : [matched.slug];
}

const searchResults = cases.map(item => {
  const terms = tokens(item.text);
  const web = searchOccupations(occupations, item.text, 8).map(occupation => occupation.slug);
  const candidates = rankOccupations(item.text, occupations).map(occupation => occupation.slug);
  const supportedPhraseFallback = web.length ? web : findSupportedPhrase(terms);
  const intentWarning = inspectIntent(item.text);
  const focusedWarning = inspectFocusedIntent(item.text);
  const focusedFallback = intentWarning || focusedWarning ? [] : web.length ? web : findFocusedOccupation(item.text);
  return {
    ...item,
    web,
    lexical: lexicalEngine.rank(item.text, 8).map(occupation => occupation.slug),
    candidates,
    fallback: web.length ? web : candidates.slice(0, 8),
    limitedFallback: web.length || new Set(terms).size < 2 ? web : candidates.slice(0, 8),
    phraseFallback: web.length ? web : findCatalogPhrases(terms, true),
    phraseTermsFallback: web.length ? web : findCatalogPhrases(terms, false),
    supportedPhraseFallback,
    intentWarning,
    intentGuardedFallback: intentWarning ? [] : supportedPhraseFallback,
    focusedWarning,
    focusedFallback,
    lessonAwareFallback: web.length ? focusedFallback : refinePrivateLesson(item.text, focusedFallback),
  };
});

type ResultList = Exclude<keyof typeof searchResults[number], 'id' | 'group' | 'text' | 'expected' | 'intentWarning' | 'focusedWarning'>;

function evaluate(key: ResultList) {
  const determinate = searchResults.filter(item => item.expected.length > 0);
  const ambiguous = searchResults.filter(item => item.expected.length === 0);
  function hasExpected(item: typeof searchResults[number], limit: number) {
    return item.expected.some(slug => item[key].slice(0, limit).includes(slug));
  }
  return {
    determinate: determinate.length,
    matched_first: determinate.filter(item => hasExpected(item, 1)).length,
    matched_first_three: determinate.filter(item => hasExpected(item, 3)).length,
    matched_any: determinate.filter(item => hasExpected(item, item[key].length)).length,
    determinate_empty: determinate.filter(item => item[key].length === 0).length,
    ambiguous: ambiguous.length,
    ambiguous_with_results: ambiguous.filter(item => item[key].length > 0).length,
  };
}

console.log(JSON.stringify({
  sample,
  catalog_size: occupations.length,
  web: evaluate('web'),
  web_lexical: evaluate('lexical'),
  server_candidates: evaluate('candidates'),
  web_with_lexical_fallback: evaluate('fallback'),
  web_with_limited_lexical_fallback: evaluate('limitedFallback'),
  web_with_catalog_phrase_fallback: evaluate('phraseFallback'),
  web_with_catalog_phrase_terms_fallback: evaluate('phraseTermsFallback'),
  web_with_supported_phrase_fallback: evaluate('supportedPhraseFallback'),
  web_with_supported_phrase_and_intent_guard: evaluate('intentGuardedFallback'),
  web_with_focused_lexical_fallback: evaluate('focusedFallback'),
  web_with_lesson_topic_fallback: evaluate('lessonAwareFallback'),
  intent_flags: {
    determinate: searchResults.filter(item => item.expected.length > 0 && item.intentWarning).length,
    ambiguous: searchResults.filter(item => item.expected.length === 0 && item.intentWarning).length,
  },
  cases: searchResults,
}, null, 2));
