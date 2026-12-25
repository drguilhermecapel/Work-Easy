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
});
