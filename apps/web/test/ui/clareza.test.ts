import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
const screens = ['pages', 'components'].flatMap(folder =>
  (readdirSync(join(ROOT, folder), { recursive: true }) as string[]).filter(file => file.endsWith('.tsx')).map(file => join(folder, file)),
);
// `flex` takes away the triangle the browser draws, so what opens looks like a loose title
const NO_ARROW = /<summary className="[^"]*\bflex\b[^"]*">(?:(?!<\/summary>|Chevron)[\s\S])*<\/summary>/;

/** What comes inside each `<Button …>` of a file: a `>` between braces (`() => …`) does not end it. */
const buttons = (text: string) =>
  [...text.matchAll(/<Button\b/g)].map(({ index }) => {
    let depth = 0;
    let end = index;
    while (end < text.length && (text[end] !== '>' || depth > 0)) {
      if (text[end] === '{') depth += 1;
      if (text[end] === '}') depth -= 1;
      end += 1;
    }
    return text.slice(index, end);
  });
/** A blue button that is off because of what the person has not answered: `!ready`, `!text.trim()`, `rating < 1`. */
const offByAnswer = (button: string) =>
  button.includes('variant="simple"') && /(?<!!)!(?!!)|\.trim\(|\.length|=== (?:null|''|0)|< \d/.test(/disabled=\{([^}]*)\}/.exec(button)?.[1] ?? '');
// The price is still being read, and the screen says so
const WAITING = 'components/mobility/screen/RidePickupStep.tsx';

describe('what a lay person sees in the new screens', () => {
  it('draws no black frame around a title that only receives the focus', () => {
    expect(read('index.css')).toMatch(/:is\(h1, h2, h3, p\)\[tabindex='-1'\]:focus \{\s*outline: none;/);
  });

  it('keeps the words of a blue button white while it waits, on the ride screens too', () => {
    const rules = read('components/mobility/journey.css').match(/\.journey button:disabled[^{]*\{[^}]*\}/g) ?? [];
    expect(rules.filter(rule => /[^-]color:/.test(rule))).toEqual([expect.stringContaining(':not(.bg-primary)')]);
  });

  it('shows an arrow on everything that opens', () => {
    expect('<summary className="flex min-h-11">Mais opções</summary>').toMatch(NO_ARROW);
    expect('<summary className="flex min-h-11">Mais opções <ChevronDown /></summary>').not.toMatch(NO_ARROW);
    expect(screens.length).toBeGreaterThan(100);
    expect(screens.filter(file => NO_ARROW.test(read(file)))).toEqual([]);
  });

  // A pale button explains nothing: it stays on and, tapped too early, says in one line what is missing
  it('never turns the main button off because an answer is missing', () => {
    expect(buttons('<Button variant="simple" onClick={() => go()} disabled={!ready || busy}>Salvar</Button>').some(offByAnswer)).toBe(true);
    expect(buttons('<Button variant="simple" disabled={!!busy} onClick={() => go()}>Salvar</Button>').some(offByAnswer)).toBe(false);
    const people = screens.filter(file => !file.includes('admin') && file !== WAITING);
    expect(people.filter(file => buttons(read(file)).some(offByAnswer))).toEqual([]);
  });
});
