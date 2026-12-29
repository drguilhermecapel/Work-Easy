// Whether two names written by hand are of the same person (pages/pro/Orcamentos.tsx). The phone of a client goes with
// the name: a mistake here sends the quote of one client to the WhatsApp of another. In doubt, they are two people: then
// the quote goes without a number, and who sends it picks the contact.

const TITLES = new Set(['seu', 'dona', 'sr', 'sra', 'dr', 'dra']);
const LINKS = new Set(['da', 'de', 'do', 'das', 'dos']);

/** The words of a name without accents, titles and particles; all of them when nothing else is left. */
export const nameWords = (name: string): string[] => {
  const words = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\./g, ' ').trim().split(/\s+/);
  const own = words.filter(word => !TITLES.has(word) && !LINKS.has(word));
  return own.length > 0 ? own : words;
};

/** One letter wrong, missing, left over, or two that changed places. */
const oneSlip = (a: string, b: string): boolean => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 3) return false;
  let at = 0;
  while (at < short.length && short[at] === long[at]) at++;
  const [s, l] = [short.slice(at), long.slice(at)];
  return s === l.slice(1) || (s.length === l.length && (s.slice(1) === l.slice(1) || (s[0] === l[1] && s[1] === l[0] && s.slice(2) === l.slice(2))));
};

/** A surname corrected ("Dias", "Diaz") or written whole ("D.", "Dias"). */
const sameSurname = (a: string, b: string): boolean => a === b || oneSlip(a, b) || ((a.length === 1 || b.length === 1) && a[0] === b[0]);

/**
 * The same first name, and no surname that contradicts the other: written whole, made shorter or corrected by one letter.
 * A slip in the first name counts only beside the same surname, and never in its last letter: "Daniela" is not "Daniel".
 */
export const samePerson = (one: string, other: string): boolean => {
  const [[first, ...rest], [otherFirst, ...otherRest]] = [nameWords(one), nameWords(other)];
  if (!first || !otherFirst) return false;
  if (first !== otherFirst) {
    return rest.length > 0 && rest.join(' ') === otherRest.join(' ') && first.at(-1) === otherFirst.at(-1) && oneSlip(first, otherFirst);
  }
  const [fewer, more] = rest.length <= otherRest.length ? [rest, otherRest] : [otherRest, rest];
  return fewer.every(word => more.some(surname => sameSurname(word, surname)));
};
