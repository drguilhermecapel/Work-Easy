import { describe, expect, it } from 'vitest';
import areasData from '../catalog/areas.json';
import intentsData from '../catalog/intents.json';
import { AREAS, OCCUPATIONS, findActiveOccupation, findOccupation, loadPolicies } from '../catalog';
import { createLexicalEngine } from '../catalog/lexicalSearch';
import { searchCatalog, searchServices } from '../catalog/search';
import type { Occupation, OccupationPolicy } from '../catalog/types';

// DD253: the catalog keeps the main services of each category. A slice of one of them ("into") is out of every list,
// but its name still finds the main service and its links still open it.

interface Item { slug: string; name: string; synonyms: string[]; active?: boolean; into?: string }
const items: Item[] = areasData.areas.flatMap(area => area.occupations as Item[]);
const merged = items.filter((item): item is Item & { into: string } => !!item.into);
const engine = createLexicalEngine(OCCUPATIONS, intentsData);

/**
 * What a merge may leave out, and why. Everything else the slice asked for, the main service asks for too.
 * - Nursing specialties: the certificate proved the title of specialist, and nobody is listed with that title now.
 * - Gardens of buildings: the course was for work at height, which stays with "Poda e remoção de árvores".
 */
const COURSE_NOT_ASKED = (slug: string): boolean =>
  slug.startsWith('enfermagem-') || slug === 'manutencao-de-jardins-para-condominios-e-empresas';

describe('services merged into a main one (DD253)', () => {
  it('point straight at an active service', () => {
    expect(merged.length).toBeGreaterThan(900);
    const active = new Set(OCCUPATIONS.map(o => o.slug));
    for (const item of merged) {
      expect(item.active, item.slug).toBe(false);
      expect(active.has(item.into), `${item.slug} -> ${item.into}`).toBe(true);
    }
  });

  it('leave a catalog short enough to browse, with no area empty', () => {
    expect(OCCUPATIONS.length).toBeLessThan(760);
    for (const area of AREAS) expect(area.occupations.length, area.slug).toBeGreaterThanOrEqual(5);
  });

  it('open the main service by their old address and keep their own name for what already exists', () => {
    for (const item of merged) {
      expect(findActiveOccupation(item.slug)?.slug, item.slug).toBe(item.into);
      expect(findOccupation(item.slug)?.name, item.slug).toBe(item.name);
    }
  });

  it('are in no list and no result', () => {
    const gone = new Set(merged.map(item => item.slug));
    expect(OCCUPATIONS.filter(o => gone.has(o.slug))).toEqual([]);
    for (const item of merged) {
      expect(engine.rank(item.name).filter(o => gone.has(o.slug)), item.slug).toEqual([]);
    }
  });

  // The two searches: the one that understands phrases, and the simple one that answers while it loads
  it.each<[string, (query: string) => Occupation[]]>([
    ['with the engine', query => engine.rank(query)],
    ['without it', query => searchCatalog(query, 60).flatMap(group => group.items)],
  ])('are found by the old name, %s', (_, search) => {
    const lost = merged.filter(item => !search(item.name).slice(0, 5).some(o => o.slug === item.into))
      .map(item => `${item.name} -> ${item.into}: ${search(item.name).slice(0, 5).map(o => o.slug).join(', ')}`);
    expect(lost).toEqual([]);
    // One search for each of the names that left: about 12 s on the CI machine, too close to the common limit of 15 s
  }, 60_000);

  it('are one answer, not several slices of the same thing', () => {
    for (const [query, slug] of [
      ['ar condicionado', 'conserto-de-ar-condicionado'], ['fisioterapia', 'fisioterapeuta'], ['advogado trabalhista', 'advogado'],
      ['poço artesiano', 'poco-artesiano'], ['aula de inglês', 'aulas-de-idiomas'], ['fotógrafo de casamento', 'fotografo'],
      ['instalação de chuveiro', 'eletricista-residencial-e-comercial'], ['conserto de geladeira', 'tecnico-de-eletrodomesticos'],
    ]) expect(searchServices(query, engine)[0]?.slug, query).toBe(slug);
  });
});

describe('a merge never loosens the rules', async () => {
  const policies = await loadPolicies();
  const strictness = { comissao_primeiro_servico: 0, so_assinatura: 1, sob_consulta_juridica: 2 };
  const loosened = (from: OccupationPolicy, into: OccupationPolicy, slug: string): string[] => [
    ...(from.regulated && !into.regulated ? ['registro'] : []),
    ...from.verification.filter(step => !into.verification.includes(step) && !(step === 'certificado_curso' && COURSE_NOT_ASKED(slug))),
    ...(strictness[into.billing] < strictness[from.billing] ? ['cobrança'] : []),
    ...(into.ratingRanking && !from.ratingRanking ? ['ranking'] : []),
    ...(from.laborLock && !into.laborLock ? ['vínculo doméstico'] : []),
    ...(from.audienceMinors && !into.audienceMinors ? ['menores'] : []),
    ...(from.providerType === 'somente_empresa_licenciada' && into.providerType !== from.providerType ? ['empresa licenciada'] : []),
  ];

  it('documents, registry, billing, ranking and who may offer it are at least as strict in the main service', () => {
    const broken = merged.map(item => [item.slug, item.into, loosened(policies[item.slug], policies[item.into], item.slug)] as const)
      .filter(([, , rules]) => rules.length > 0);
    expect(broken).toEqual([]);
  });
});
