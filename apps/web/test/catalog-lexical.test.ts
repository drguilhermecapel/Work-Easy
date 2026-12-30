import { describe, expect, it } from 'vitest';
import { OCCUPATIONS, findActiveOccupation, findOccupation } from '../catalog';
import intents from '../catalog/intents.json';
import { LAUNCH_AREA_SLUGS } from '../catalog/prose.mjs';
import { createLexicalEngine, editDistance, foldText, queryTokens, stem } from '../catalog/lexicalSearch';
import { loadLexicalEngine } from '../catalog/lexicalLoader';
import { searchCatalog, searchServices } from '../catalog/search';
import type { Occupation } from '../catalog/types';
import { searchOccupations } from '../utils/search';
import {
  contextCases, initialCases, intentCases, lessonCases, qaCases, validationCases,
} from '../scripts/occupation-search-validation';
import {
  FRASES_DE_CORRIDA, FRASES_DE_QUEM_PRECISA, FRASES_DE_QUEM_TRABALHA, FRASES_LEIGAS, FRASES_QUE_NAO_SAO_CORRIDA,
} from './fixtures/frases-leigas';

// Plan SC-02: the search understands lay phrases on the device, without a server and without AI.

const engine = createLexicalEngine(OCCUPATIONS, intents);
const top = (text: string, limit = 3) => engine.rank(text, limit).map(occupation => occupation.slug);
/** The labels are frozen with the names of their day: a service merged since then is its main one (DD253). */
const today = (slugs: readonly string[]): string[] => slugs.map(slug => findActiveOccupation(slug)?.slug ?? slug);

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

  it('is written folded, and no word is there twice', () => {
    const lists = [...Object.values(intents.problems), intents.transport, intents.rideWords, Object.keys(intents.spellings), Object.values(intents.spellings)];
    expect(lists.flat().filter(term => term !== foldText(term))).toEqual([]);
    const repeated = lists.slice(0, -1).flatMap(list => list.filter((term, index) => list.indexOf(term) !== index));
    expect(repeated).toEqual([]);
  });

  it('brings, for each everyday word, every service that word is about before any partial name', () => {
    const owners = new Map<string, string[]>();
    for (const [slug, terms] of Object.entries(intents.problems)) for (const term of terms) owners.set(term, [...(owners.get(term) ?? []), slug]);
    const lost = [...owners].filter(([term, slugs]) => !slugs.every(slug => top(term).includes(slug))).map(([term]) => term);
    expect(lost).toEqual([]);
  });
});

describe('lexical search engine', () => {
  it('brings the four target phrases in the top 3', () => {
    const targets = [
      ['minha pia está vazando', 'encanador'],
      ['limpar a casa', 'diarista'],
      ['eletrecista', 'eletricista-residencial-e-comercial'],
      ['aula de inglês', 'aulas-de-idiomas'],
    ] as const;
    for (const [text, slug] of targets) {
      expect(findOccupation(slug), slug).toBeDefined();
      expect(top(text), text).toContain(slug);
    }
  });

  it('hits the 20 frozen lay phrases in the top 3', () => {
    expect(FRASES_LEIGAS).toHaveLength(20);
    for (const frase of FRASES_LEIGAS) for (const slug of frase.expected) expect(findOccupation(slug), slug).toBeDefined();
    const misses = FRASES_LEIGAS.filter(frase => !today(frase.expected).some(slug => top(frase.text).includes(slug)));
    expect(misses.map(frase => frase.text)).toEqual([]);
  });

  it.each([
    ['who needs a service', FRASES_DE_QUEM_PRECISA],
    ['who works', FRASES_DE_QUEM_TRABALHA],
  ])('answers first what %s means', (_, frases) => {
    for (const frase of frases) for (const slug of frase.expected) expect(findOccupation(slug), slug).toBeDefined();
    const misses = frases.filter(frase => !today(frase.expected).includes(top(frase.text, 1)[0]));
    expect(misses.map(frase => `${frase.text} -> ${top(frase.text).join(', ')}`)).toEqual([]);
  });

  it('hits at least 90% of the annotated cases in the top 3, with no case lost against the old engine', () => {
    const cases = [...initialCases, ...qaCases, ...validationCases, ...intentCases, ...contextCases, ...lessonCases]
      .filter(item => item.expected.length > 0);
    const hit = (slugs: string[], expected: readonly string[]) => expected.some(slug => slugs.slice(0, 3).includes(slug));
    const lost: string[] = [];
    let hits = 0;
    for (const item of cases) {
      const expected = today(item.expected);
      const now = hit(top(item.text), expected);
      const before = hit(searchOccupations(OCCUPATIONS, item.text, 3).map(occupation => occupation.slug), expected);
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

  it('tolerates one typo in a word of 5 to 7 letters, two from 8, and guesses nothing for a shorter word', () => {
    expect(editDistance('eletrecista', 'eletricista', 2)).toBe(1);
    expect(editDistance('pnue', 'pneu', 1)).toBe(1); // a swap counts as one
    expect(editDistance('abcd', 'wxyz', 1)).toBe(2); // gives up past the limit
    expect(top('manicuri')).toContain('manicure-e-pedicure');
    expect(top('eletrisista')).toContain('eletricista-residencial-e-comercial');
    expect(top('pintr', 1)).toEqual(['pintor']);
    // "moda" and "doca" are one letter away
    expect(top('moça')).toEqual([]);
    expect(top('dona')).toEqual([]);
  });

  it('knows the spellings too far from the right word for that', () => {
    expect(editDistance('fachina', 'faxina', 1)).toBe(2);
    expect(top('fachina')).toEqual(top('faxina'));
    // Not only the word alone: "limpesa" and "limpeza" lead to the same place in a phrase too
    expect(top('limpesa de sofá', 1)).toEqual(top('limpeza de sofá', 1));
  });

  it('folds accents, drops stopwords and keeps "casa" only when the phrase is about cleaning', () => {
    expect(foldText('Táxi, já!')).toBe('taxi ja');
    expect(queryTokens('minha pia está vazando')).toEqual(['pia', 'vazando']);
    expect(queryTokens('pintar a casa')).toEqual(['pintar']);
    expect(queryTokens('limpar a casa')).toEqual(['limpar', 'casa']);
    expect(queryTokens('moça pra ajudar em casa')).toEqual(['casa']); // nothing else was said
    expect(stem('pintar')).toBe(stem('pintor'));
  });

  it('ignores who does the work, never who it is for', () => {
    expect(queryTokens('moça da limpeza')).toEqual(['limpeza']);
    expect(queryTokens('uma pessoa pra pintar')).toEqual(['pintar']);
    expect(queryTokens('alguém, senhora ou rapaz')).toEqual([]);
    expect(queryTokens('saúde da mulher')).toEqual(['saude', 'mulher']);
    expect(queryTokens('corte para homem')).toEqual(['corte', 'homem']);
  });

  it('understands how a person who works opens the phrase', () => {
    expect(queryTokens('eu trabalho com elétrica')).toEqual(['eletrica']);
    expect(queryTokens('mexo com elétrica')).toEqual(['eletrica']);
    expect(queryTokens('sou pedreiro')).toEqual(['pedreiro']);
  });

  it('reads a word from its second letter, even one that is also a stopword', () => {
    expect(top('ele')).toContain('eletricista-residencial-e-comercial');
    expect(top('di')).toContain('diarista');
    expect(top('a')).toEqual([]);
  });

  it('keeps an everyday word whole, and guesses only the nearest spelling', () => {
    const none = (text: string, slug: string) => expect(engine.rank(text).map(occupation => occupation.slug), text).not.toContain(slug);
    none('bolo', 'impermeabilizador'); // "bolor"
    none('pneu careca', 'pneumologista');
    none('minha pia está vazando', 'aulas-de-piano-e-teclado');
    none('dormir com minha mãe', 'maestro-regente-e-coral');
    none('dearista', 'dentista');
    // A word still being typed goes on being the start of others
    expect(top('eletric')).toContain('eletricista-residencial-e-comercial');
  });

  it('answers without a service of intents.json that the catalogue it was given lacks', () => {
    const other = createLexicalEngine(OCCUPATIONS.filter(({ slug }) => slug === 'pintor'), intents);
    expect(other.rank('fachina')).toEqual([]);
    expect(other.rank('pintor').map(({ slug }) => slug)).toEqual(['pintor']);
  });

  it('knows that a day of the week says when, not what', () => {
    expect(top('faxineira pra sexta feira')).toEqual(['diarista']);
    expect(top('babá no sábado')).toContain('baba');
    expect(top('segunda opinião médica', 1)).toEqual(today(['segunda-opiniao-medica']));
    expect(top('estande pra feira')).toContain('montagem-de-estandes-e-cenografia');
  });

  it('tells half a phrase from a phrase it does not know', () => {
    for (const text of ['preciso de uma', 'quero', 'alguém pra']) expect(engine.saysWhat(text), text).toBe(false);
    for (const text of ['xyzzy', 'preciso de uma faxina', 'casa']) expect(engine.saysWhat(text), text).toBe(true);
  });

  it('finds a service by its slug, for the Home that does not import the catalogue', () => {
    expect(engine.find('encanador')?.name).toBe('Encanador');
    expect(engine.find('nao-existe')).toBeUndefined();
  });

  it('never breaks a tie by the alphabet: launch areas first, then the catalog order', () => {
    const item = (slug: string, name: string, areaSlug: string): Occupation =>
      ({ slug, name, areaSlug, family: 'Grupo comum', synonyms: [] });
    const catalog = [item('zeta', 'Zeta', 'outra'), item('alfa', 'Alfa', 'outra'), item('lancamento', 'Omega', 'limpeza')];
    const ties = createLexicalEngine(catalog, { problems: {}, spellings: {}, transport: [], rideWords: [], featured: [] });
    expect(ties.rank('grupo comum').map(occupation => occupation.slug)).toEqual(['lancamento', 'zeta', 'alfa']);
  });

  it('finds nothing for words the catalog does not know', () => {
    expect(engine.rank('xyzzy')).toEqual([]);
    expect(engine.rank('')).toEqual([]);
  });

  it('knows who asks for a ride, and who asks for or offers something else about cars', () => {
    expect(FRASES_DE_CORRIDA.filter(text => !engine.isRide(text))).toEqual([]);
    expect(FRASES_QUE_NAO_SAO_CORRIDA.filter(text => engine.isRide(text))).toEqual([]);
  });

  it('knows who looks for work, and shows no service to hire then', () => {
    const work = ['emprego', 'procuro emprego', 'estou desempregada', 'renda extra', 'quero trabalhar', 'preciso trabalhar', 'trabalhar como diarista',
      'quero trabalhar no uber', 'procuro trabalho', 'quero um bico', 'vaga', 'procuro vaga de diarista', 'tem vaga para pedreiro?', 'quero dirigir',
      'quero ser motorista', 'quero ser cuidadora', 'quero ser contratada', 'queria ser empregada doméstica', 'gostaria de ser advogada',
      'mandar currículo para emprego', 'sou diarista', 'eu sou pintor', 'eu trabalho de pedreiro', 'trabalho com pintura', 'mexo com elétrica'];
    expect(work.filter(text => !engine.isWork(text))).toEqual([]);
    expect(work.filter(text => engine.services(text).length > 0)).toEqual([]);
    // Who wants to drive is not told first that there are no drivers
    expect([...work, 'gostaria de ser motorista', 'quero ser taxista', 'quero ser uber'].filter(text => engine.isRide(text))).toEqual([]);
    const hire = ['diarista', 'empregada doméstica', 'alguém para trabalhar em casa', 'moça para trabalhar na minha casa', 'trabalho de escola',
      'preciso trabalhar e não tenho com quem deixar meu filho', 'vaga de garagem', 'bico do fogão entupido', 'sou idosa e moro só', 'sou cadeirante',
      'quero ser atendida em casa', 'gostaria de ser visitada por enfermeira', 'queria ser orientada por advogado', 'quero ser acompanhada no médico',
      'quero ser maquiada', 'fazer currículo', 'quero aprender a dirigir', 'medicina do trabalho', 'motorista', 'minha pia está vazando'];
    expect(hire.filter(text => engine.isWork(text))).toEqual([]);
    const first = (text: string) => engine.services(text)[0]?.slug;
    expect(first('gostaria de ser visitada por enfermeira')).toBe('enfermeiro');
    expect(first('queria ser orientada por advogado')).toBe('advogado');
    expect(first('quero ser maquiada')).toBe('maquiagem');
    expect(first('fazer currículo')).toBe('revisao-de-curriculo-linkedin-e-entrevistas');
  });

  it('reads as the words they are "constructor", which every object of the language has, and "do-in"', () => {
    for (const slug of top('constructor')) expect(JSON.stringify(findOccupation(slug)), slug).toMatch(/constru/i);
    for (const text of ['do-in', 'do in']) expect(top(text, 1), text).toEqual(['shiatsu-e-acupressao']);
  });

  it('leaves to the ride screens the drivers they call, and only when a ride is asked for', () => {
    const drivers = ['motorista-de-aplicativo', 'taxista', 'mototaxista'];
    const services = (text: string) => engine.services(text).map(occupation => occupation.slug);
    for (const text of FRASES_DE_CORRIDA) expect(services(text).filter(slug => drivers.includes(slug)), text).toEqual([]);
    // The other drivers are still a service, and so is everything else the words mean
    expect(services('motorista')).toContain('motorista-particular');
    expect(services('me leva no hospital')).toContain('cuidador-de-idosos');
    // Who works as one still finds the trade
    expect(top('sou taxista', 1)).toEqual(['taxista']);
    expect(engine.rank('uber').map(occupation => occupation.slug)).toContain('motorista-de-aplicativo');
  });

  it('adds to the way to the rides at most two services, the ones the phrase is about', () => {
    const services = (text: string) => engine.services(text).map(occupation => occupation.slug);
    for (const text of FRASES_DE_CORRIDA) expect(services(text).length, text).toBeLessThanOrEqual(2);
    expect(services('preciso ir no hospital')).toEqual(['cuidador-de-idosos', 'motorista-particular']);
    expect(services('preciso de um carro para me levar')).toEqual(['motorista-particular']);
    expect(services('ir para o aeroporto')).toEqual(['transfer-de-aeroporto']);
    // Not the mechanic, for the "motor" in it
    expect(services('motorista')).toEqual(['motorista-particular', 'transporte-executivo']);
    // "trabalho" and "centro" alone would bring occupational medicine and a day centre
    for (const text of ['me busca no trabalho', 'preciso ir ao centro', 'carona']) expect(services(text), text).toEqual([]);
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

  it('takes the answer of the engine as final, even when it is nothing', async () => {
    const loaded = await loadLexicalEngine();
    // The old search finds "moça" inside "remoção"
    expect(searchCatalog('moca', 6).length).toBeGreaterThan(0);
    expect(searchCatalog('moca', 6, loaded)).toEqual([]);
    expect(searchCatalog('a', 6, loaded)).toEqual([]);
  });
});

describe('searchServices', () => {
  it('answers services one by one, best first, never groups', async () => {
    const loaded = await loadLexicalEngine();
    for (const text of ['faxina', 'faxinera', 'fachina', 'limpeza']) expect(searchServices(text, loaded)[0].slug, text).toBe('diarista');
    expect(searchServices('fachina', loaded)[0]).not.toHaveProperty('items');
    expect(searchServices('uber', loaded).map(service => service.slug)).not.toContain('motorista-de-aplicativo');
  });

  it('answers by name while the engine is not there', () => {
    expect(searchServices('encanador')[0].slug).toBe('encanador');
    expect(searchServices('minha pia está vazando')).toEqual([]);
    expect(searchServices('a')).toEqual([]);
  });
});
