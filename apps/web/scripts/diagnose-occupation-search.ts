// IA-03.1. Run from apps/web with Node >=22. The cases are synthetic and have no provider data.
import { readFileSync } from 'node:fs';
import { searchOccupations } from '../utils/search.ts';
import { rankOccupations, tokens } from '../supabase/functions/_shared/assist.ts';
import type { Occupation } from '../catalog/types.ts';

const catalog = JSON.parse(readFileSync(new URL('../catalog/areas.json', import.meta.url), 'utf8')) as {
  areas: { slug: string; occupations: Omit<Occupation, 'areaSlug'>[] }[];
};
const occupations = catalog.areas.flatMap(area => area.occupations.map(occupation => ({ ...occupation, areaSlug: area.slug })));

const cases = [
  { id: 'C01', group: 'catálogo', text: 'Encanador', expected: ['encanador'] },
  { id: 'C02', group: 'catálogo', text: 'montador de móveis', expected: ['montador-de-moveis'] },
  { id: 'C03', group: 'catálogo', text: 'costureira', expected: ['costureira'] },
  { id: 'S01', group: 'sinônimo', text: 'faxina', expected: ['diarista'] },
  { id: 'S02', group: 'sinônimo', text: 'tratamento de cupim', expected: ['descupinizacao'] },
  { id: 'S03', group: 'sinônimo', text: 'dog walker', expected: ['passeador-de-caes'] },
  { id: 'S04', group: 'sinônimo', text: 'higienização de sofá', expected: ['limpeza-de-estofados'] },
  { id: 'D01', group: 'descrição', text: 'minha pia está vazando', expected: ['encanador'] },
  { id: 'D02', group: 'descrição', text: 'preciso pintar duas paredes', expected: ['pintor'] },
  { id: 'D03', group: 'descrição', text: 'montar um armário de cozinha', expected: ['montador-de-moveis'] },
  { id: 'D04', group: 'descrição', text: 'trocar um vidro da janela', expected: ['vidraceiro'] },
  { id: 'D05', group: 'descrição', text: 'ar condicionado não gela', expected: ['conserto-de-ar-condicionado'] },
  { id: 'D06', group: 'descrição', text: 'preciso trocar a fechadura da porta da frente', expected: ['chaveiro'] },
  { id: 'D07', group: 'descrição', text: 'a máquina de lavar parou de centrifugar', expected: ['conserto-de-maquina-de-lavar'] },
  { id: 'D08', group: 'descrição', text: 'meu disjuntor desarma toda vez que ligo o chuveiro', expected: ['eletricista-residencial-e-comercial'] },
  { id: 'E01', group: 'variação', text: 'eletrisista', expected: ['eletricista-residencial-e-comercial', 'eletricista-industrial'] },
  { id: 'E02', group: 'variação', text: 'encanadô', expected: ['encanador'] },
  { id: 'E03', group: 'variação', text: 'conserto de interfon', expected: ['interfone-e-videoporteiro'] },
  { id: 'N01', group: 'pedir clareza', text: 'não sei', expected: [] },
  { id: 'N02', group: 'pedir clareza', text: 'ajuda com a porta', expected: [] },
  { id: 'N03', group: 'pedir clareza', text: 'fazer manutenção', expected: [] },
  { id: 'N04', group: 'pedir clareza', text: 'preciso de ajuda', expected: [] },
  { id: 'N05', group: 'pedir clareza', text: 'como está o tempo', expected: [] },
  { id: 'N06', group: 'pedir clareza', text: 'a', expected: [] },
] as const;

const knownSlugs = new Set(occupations.map(occupation => occupation.slug));
for (const item of cases) {
  if (item.expected.some(slug => !knownSlugs.has(slug))) {
    throw new Error(`O caso ${item.id} referencia uma ocupação fora do catálogo.`);
  }
}

const searchResults = cases.map(item => {
  const web = searchOccupations(occupations, item.text, 8).map(occupation => occupation.slug);
  const candidates = rankOccupations(item.text, occupations).map(occupation => occupation.slug);
  return {
    ...item,
    web,
    candidates,
    fallback: (web.length ? web : candidates.slice(0, 8)),
    limitedFallback: (web.length || new Set(tokens(item.text)).size < 2 ? web : candidates.slice(0, 8)),
  };
});

function evaluate(key: 'web' | 'candidates' | 'fallback' | 'limitedFallback') {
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
  catalog_size: occupations.length,
  web: evaluate('web'),
  server_candidates: evaluate('candidates'),
  web_with_lexical_fallback: evaluate('fallback'),
  web_with_limited_lexical_fallback: evaluate('limitedFallback'),
  cases: searchResults,
}, null, 2));
