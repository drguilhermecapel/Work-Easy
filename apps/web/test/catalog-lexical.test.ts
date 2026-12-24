import { describe, expect, it } from 'vitest';
import { OCCUPATIONS, findOccupation } from '../catalog';
import intents from '../catalog/intents.json';
import { LAUNCH_AREA_SLUGS } from '../catalog/prose.mjs';
import { createLexicalEngine, editDistance, foldText, queryTokens, stem } from '../catalog/lexicalSearch';
import { loadLexicalEngine } from '../catalog/lexicalLoader';
import { searchCatalog } from '../catalog/search';
import type { Occupation } from '../catalog/types';
import { searchOccupations } from '../utils/search';
import {
  contextCases, initialCases, intentCases, lessonCases, qaCases, validationCases,
} from '../scripts/occupation-search-validation';
import { FRASES_LEIGAS } from './fixtures/frases-leigas';

// Plan SC-02: the search understands lay phrases on the device, without a server and without AI.

const engine = createLexicalEngine(OCCUPATIONS, intents);
const top = (text: string, limit = 3) => engine.rank(text, limit).map(occupation => occupation.slug);

describe('catalog/intents.json', () => {
  it('only names occupations that exist in the catalog', () => {
    const missing = [...Object.keys(intents.problems), ...intents.featured].filter(slug => !findOccupation(slug));
    expect(missing).toEqual([]);
  });

  it('covers every launch area and the cleaning cell', () => {
    const areas = new Set(Object.keys(intents.problems).map(slug => findOccupation(slug)!.areaSlug));
    expect(LAUNCH_AREA_SLUGS.filter(area => !areas.has(area))).toEqual([]);
    expect(Object.keys(intents.problems)).toEqual(expect.arrayContaining(['diarista', 'passadeira']));
  });

  it('lists the transport words of the ride shortcut', () => {
    expect(intents.transport).toEqual(expect.arrayContaining(['taxi', 'uber', 'corrida', 'carona', 'motorista']));
  });
});

describe('lexical search engine', () => {
  it('brings the four target phrases in the top 3', () => {
    const targets = [
      ['minha pia está vazando', 'encanador'],
      ['limpar a casa', 'diarista'],
      ['eletrecista', 'eletricista-residencial-e-comercial'],
      ['aula de inglês', 'aulas-de-ingles'],
    ] as const;
    for (const [text, slug] of targets) {
      expect(findOccupation(slug), slug).toBeDefined();
      expect(top(text), text).toContain(slug);
    }
  });

  it('hits at least 18 of the 20 frozen lay phrases in the top 3', () => {
    expect(FRASES_LEIGAS).toHaveLength(20);
    for (const frase of FRASES_LEIGAS) for (const slug of frase.expected) expect(findOccupation(slug), slug).toBeDefined();
    const misses = FRASES_LEIGAS.filter(frase => !frase.expected.some(slug => top(frase.text).includes(slug)));
    expect(FRASES_LEIGAS.length - misses.length).toBeGreaterThanOrEqual(18);
  });

  it('hits at least 90% of the annotated cases in the top 3, with no case lost against the old engine', () => {
    const cases = [...initialCases, ...qaCases, ...validationCases, ...intentCases, ...contextCases, ...lessonCases]
      .filter(item => item.expected.length > 0);
    const hit = (slugs: string[], expected: readonly string[]) => expected.some(slug => slugs.slice(0, 3).includes(slug));
    const lost: string[] = [];
    let hits = 0;
    for (const item of cases) {
      const now = hit(top(item.text), item.expected);
      const before = hit(searchOccupations(OCCUPATIONS, item.text, 3).map(occupation => occupation.slug), item.expected);
      if (now) hits++;
      if (before && !now) lost.push(item.id);
    }
    expect(lost).toEqual([]);
    expect(hits / cases.length).toBeGreaterThanOrEqual(0.9);
  });

  it('keeps exact names, synonyms and prefixes typed while the word is incomplete', () => {
    expect(top('Encanador', 1)).toEqual(['encanador']);
    expect(top('passadeira', 1)).toEqual(['passadeira']);
    expect(top('faxina', 1)).toEqual(['diarista']);
    expect(top('encanad')).toContain('encanador');
    expect(top('encanadô')).toContain('encanador');
  });

  it('tolerates one typo in a word of 4 to 7 letters and two from 8 letters', () => {
    expect(editDistance('eletrecista', 'eletricista', 2)).toBe(1);
    expect(editDistance('pnue', 'pneu', 1)).toBe(1); // a swap counts as one
    expect(editDistance('abcd', 'wxyz', 1)).toBe(2); // gives up past the limit
    expect(top('manicuri')).toContain('manicure-e-pedicure');
    expect(top('eletrisista')).toContain('eletricista-residencial-e-comercial');
  });

  it('folds accents, drops stopwords and keeps "casa" only when the phrase is about cleaning', () => {
    expect(foldText('Táxi, já!')).toBe('taxi ja');
    expect(queryTokens('minha pia está vazando')).toEqual(['pia', 'vazando']);
    expect(queryTokens('pintar a casa')).toEqual(['pintar']);
    expect(queryTokens('limpar a casa')).toEqual(['limpar', 'casa']);
    expect(stem('pintar')).toBe(stem('pintor'));
  });

  it('never breaks a tie by the alphabet: launch areas first, then the catalog order', () => {
    const item = (slug: string, name: string, areaSlug: string): Occupation =>
      ({ slug, name, areaSlug, family: 'Grupo comum', synonyms: [] });
    const catalog = [item('zeta', 'Zeta', 'outra'), item('alfa', 'Alfa', 'outra'), item('lancamento', 'Omega', 'limpeza')];
    const ties = createLexicalEngine(catalog, { problems: {}, transport: [], rideWords: [], featured: [] });
    expect(ties.rank('grupo comum').map(occupation => occupation.slug)).toEqual(['lancamento', 'zeta', 'alfa']);
  });

  it('finds nothing for words the catalog does not know', () => {
    expect(engine.rank('xyzzy')).toEqual([]);
    expect(engine.rank('')).toEqual([]);
  });

  it('answers a transport word with the ride shortcut, without hiding the services', () => {
    for (const text of ['táxi', 'uber', 'corrida', 'carona', 'motorista', 'chamar um uber agora']) {
      expect(engine.isRide(text), text).toBe(true);
    }
    for (const text of ['táxi dog', 'motorista particular', 'aula de corrida', 'minha pia está vazando', 'carro']) {
      expect(engine.isRide(text), text).toBe(false);
    }
    expect(top('motorista', 8)).toContain('motorista-particular');
  });
});

describe('searchCatalog with the lexical engine', () => {
  it('keeps its contract and answers a lay phrase only when the engine is passed', async () => {
    const loaded = await loadLexicalEngine();
    expect(searchCatalog('minha pia está vazando', 6)).toEqual([]);
    const [first] = searchCatalog('minha pia está vazando', 6, loaded);
    expect(first.items.map(occupation => occupation.slug)).toContain('encanador');
    expect(searchCatalog('faxina', 1, loaded)[0].items[0].slug).toBe('diarista');
  });

  it('falls back to the old search for what the engine cannot read yet (two letters, a stopword being typed)', async () => {
    const loaded = await loadLexicalEngine();
    expect(searchCatalog('ele', 6, loaded)).toEqual(searchCatalog('ele', 6));
    expect(searchCatalog('a', 6, loaded)).toEqual([]);
  });
});
