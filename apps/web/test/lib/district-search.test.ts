import { describe, expect, it } from 'vitest';
import neighborhoods from '../../data/neighborhoods.json';
import { POPULAR_NAMES, districtLabel, namedDistrict, searchDistricts } from '../../lib/districtSearch';

/** What the screen would show for a text, in order. */
const shown = (text: string) => searchDistricts(text, neighborhoods).map(hit => districtLabel(hit.district.name, hit.known));
const chosen = (text: string) => {
  const hit = namedDistrict(text, neighborhoods);
  return hit && districtLabel(hit.district.name, hit.known);
};

describe('searchDistricts', () => {
  it('only names districts that exist, and never repeats an official name', () => {
    const slugs = new Set(neighborhoods.map(n => n.slug));
    expect(Object.keys(POPULAR_NAMES).filter(slug => !slugs.has(slug))).toEqual([]);
    const official = new Set(neighborhoods.map(n => n.name));
    expect(Object.values(POPULAR_NAMES).flat().filter(name => official.has(name))).toEqual([]);
  });

  it.each([
    ['Vila Madalena', 'Vila Madalena (Pinheiros)'],
    ['madalena', 'Vila Madalena (Pinheiros)'],
    ['Vila Clementino', 'Vila Clementino (Vila Mariana)'],
    ['paraíso', 'Paraíso (Vila Mariana)'],
    ['Vila Olímpia', 'Vila Olímpia (Itaim Bibi)'],
    ['Higienópolis', 'Higienópolis (Consolação)'],
    ['Heliópolis', 'Heliópolis (Sacomã)'],
    ['Paraisópolis', 'Paraisópolis (Vila Andrade)'],
    ['aclimação', 'Aclimação (Liberdade)'],
  ])('finds the district behind the popular name %s', (typed, label) => {
    expect(shown(typed)[0]).toBe(label);
  });

  it.each([
    ['vl olimpia', 'Vila Olímpia (Itaim Bibi)'],
    ['jd angela', 'Jardim Ângela'],
    ['Jd. Paulista', 'Jardim Paulista'],
    ['sta cecilia', 'Santa Cecília'],
    ['cid. tiradentes', 'Cidade Tiradentes'],
    ['s miguel paulista', 'São Miguel'],
    ['mboi mirim', "M'Boi Mirim (Jardim Ângela)"],
  ])('understands the usual short form %s', (typed, label) => {
    expect(shown(typed)[0]).toBe(label);
  });

  // "Jardim São Paulo" has the name of the city in it: whoever writes only the city has not said where yet
  it.each(['São Paulo', 'sao paulo', 'São Paulo SP', 'SP', 'cidade de São Paulo', 'São Paulo capital'])('does not take the whole city (%s) for one bairro', typed => {
    expect(shown(typed)).toEqual([]);
    expect(chosen(typed)).toBeNull();
    expect(shown('jardim sao paulo')[0]).toMatch(/^Jardim São Paulo/);
  });

  // The field says "não achamos" from the third letter on: half a name must not be refused on the way
  it.each(['sta cecilia', 'sto amaro', 'jd paulista', 'vl mariana', 'cid ademar', 's lucas'])('refuses nothing on the way to %s', whole => {
    const halves = Array.from(whole, (_, index) => whole.slice(0, index + 1)).filter(half => half.trim().length > 2);
    expect(halves.filter(half => shown(half).length === 0)).toEqual([]);
  });

  it.each([
    ['pinhero', 'Pinheiros'],
    ['guaianazes', 'Guaianases'],
    ['vila olipia', 'Vila Olímpia (Itaim Bibi)'],
    ['eliopolis', 'Heliópolis (Sacomã)'],
    ['jabacuara', 'Jabaquara'],
    ['tatuap', 'Tatuapé'],
  ])('forgives the wrong letter in %s', (typed, label) => {
    expect(shown(typed)[0]).toBe(label);
  });

  it('puts the official name first and lists each district once', () => {
    const saude = shown('saúde');
    expect(saude[0]).toBe('Saúde');
    expect(new Set(saude).size).toBe(saude.length);
    expect(searchDistricts('vila', neighborhoods)).toHaveLength(6);
  });

  it('shows every side of a bairro that spans districts', () => {
    expect(shown('centro')).toEqual(['Centro (República)', 'Centro (Sé)']);
    expect(shown('brooklin')).toEqual(['Brooklin (Campo Belo)', 'Brooklin (Itaim Bibi)', 'Brooklin (Santo Amaro)']);
  });

  it('takes the other cities of the region, by their names and the ones people use (DD246)', () => {
    expect(shown('osasco')).toEqual(['Osasco']);
    expect(shown('santo andre')[0]).toBe('Santo André');
    expect(shown('granja viana')).toEqual(['Granja Viana (Cotia)']);
    expect(shown('alphaville')).toEqual(['Alphaville (Barueri)', 'Alphaville (Santana de Parnaíba)']);
  });

  it('answers nothing to a city outside the region, to a blank and to words that are no place', () => {
    for (const text of ['Campinas', 'Sorocaba', '', '   ', 'constructor']) expect(shown(text)).toEqual([]);
  });
});

describe('namedDistrict', () => {
  it('takes a name typed whole, official or popular', () => {
    expect(chosen('moema')).toBe('Moema');
    expect(chosen('Vila Madalena')).toBe('Vila Madalena (Pinheiros)');
    expect(chosen('vila maria')).toBe('Vila Maria');
  });

  it('chooses nothing while the name is not whole or answers to two districts', () => {
    for (const text of ['vila mad', 'centro', 'brooklin', 'alphaville', 'campinas', '']) expect(chosen(text)).toBeNull();
  });
});
