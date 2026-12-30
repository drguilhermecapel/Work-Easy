import { describe, expect, it } from 'vitest';
import { AREAS, OCCUPATIONS, RETIRED_OCCUPATIONS, CATEGORIES, findActiveOccupation, findOccupation, loadPolicies } from '../catalog';
import { groupFamilies } from '../catalog/groups.mjs';
import { searchCatalog } from '../catalog/search';
import { BASIC_SERVICES } from '../config/basicServices';
import { MOCK_PROVIDERS } from '../constants';
import { searchOccupations } from '../utils/search';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Area slugs that existed before the catalog grew; links and mock data use them
const ORIGINAL_AREA_SLUGS = [
  'reformas', 'limpeza', 'assistencia', 'eletricista', 'beleza', 'aulas', 'health', 'cuidados',
  'pets', 'eventos', 'autos', 'tecnologia', 'fretes', 'consultoria', 'gastronomia',
];

describe('catalog index', () => {
  it('covers every area of services with hundreds of occupations', () => {
    expect(AREAS.length).toBeGreaterThanOrEqual(25);
    expect(OCCUPATIONS.length).toBeGreaterThanOrEqual(500);
    for (const area of AREAS) expect(area.occupations.length, area.slug).toBeGreaterThan(0);
  });

  it('keeps the original area slugs', () => {
    const slugs = AREAS.map(a => a.slug);
    for (const slug of ORIGINAL_AREA_SLUGS) expect(slugs).toContain(slug);
  });

  it('uses unique, URL-safe slugs', () => {
    const areaSlugs = AREAS.map(a => a.slug);
    const occupationSlugs = OCCUPATIONS.map(o => o.slug);
    expect(new Set(areaSlugs).size).toBe(areaSlugs.length);
    expect(new Set(occupationSlugs).size).toBe(occupationSlugs.length);
    for (const slug of [...areaSlugs, ...occupationSlugs]) expect(slug).toMatch(SLUG);
  });

  it('has no duplicated occupation names', () => {
    const names = OCCUPATIONS.map(o => o.name.toLocaleLowerCase('pt-BR'));
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it('gives every occupation lower-case search synonyms other than its name', () => {
    for (const o of OCCUPATIONS) {
      expect(o.synonyms.length, o.slug).toBeGreaterThan(0);
      for (const s of o.synonyms) {
        expect(s, o.slug).toBe(s.toLocaleLowerCase('pt-BR'));
        expect(s.trim(), o.slug).not.toBe('');
      }
      expect(new Set(o.synonyms).size, o.slug).toBe(o.synonyms.length);
    }
  });

  it('resolves an icon and a description for every area', () => {
    for (const area of AREAS) {
      expect(area.icon, area.slug).toBeTruthy();
      expect(area.description.length, area.slug).toBeGreaterThan(10);
    }
  });

  it('places every area and occupation in one browsable category and family', () => {
    expect(CATEGORIES).toHaveLength(10);
    expect(new Set(CATEGORIES.map(category => category.slug)).size).toBe(CATEGORIES.length);
    const areas = CATEGORIES.flatMap(category => category.areas);
    expect(areas.map(area => area.slug).sort()).toEqual(AREAS.map(area => area.slug).sort());
    const families = areas.flatMap(area => groupFamilies(area.occupations));
    expect(families.flatMap(group => group.items.map(item => item.slug)).sort()).toEqual(OCCUPATIONS.map(o => o.slug).sort());
    for (const group of families) {
      expect(group.name.trim()).not.toBe('');
      expect(group.items.length, group.key).toBeGreaterThan(0);
      expect(group.items.every(o => o.family === group.name)).toBe(true);
    }
  });

  it('counts families before limiting suggestions and keeps exact names and synonyms reachable', () => {
    // Installing, cleaning and repairing it are one service now (DD253)
    const [air] = searchCatalog('AR CONDICIONADO', 1);
    expect(air.items[0].slug).toBe('conserto-de-ar-condicionado');
    expect(air.items.map(o => o.slug)).not.toContain('instalacao-de-ar-condicionado');
  });

  it('points every demo service at an existing area', () => {
    const slugs = new Set(AREAS.map(a => a.slug));
    for (const provider of MOCK_PROVIDERS) {
      for (const service of provider.services) expect(slugs, `${provider.id}/${service.id}`).toContain(service.category);
    }
  });
});

describe('services that left the catalog (DD252)', () => {
  // The others that left are part of a main service: test/catalog-merge.test.ts
  const RETIRED = ['adaptacao-para-acessibilidade', 'armador-de-ferro', 'captacao-e-reuso-de-agua-da-chuva'];
  const KEPT = ['jardineiro', 'pintor', 'montador-de-moveis', 'diarista', 'secretario-executivo', 'baba', 'cuidador-de-idosos', 'pedreiro'];

  it('are in no list, area, category or search, and only their name is still known', () => {
    expect(RETIRED_OCCUPATIONS.filter(o => !findActiveOccupation(o.slug)).map(o => o.slug).sort()).toEqual(RETIRED);
    const listed = new Set([...OCCUPATIONS, ...AREAS.flatMap(area => area.occupations)].map(o => o.slug));
    for (const slug of RETIRED) {
      const { name } = findOccupation(slug)!;
      expect(listed.has(slug), slug).toBe(false);
      expect(findActiveOccupation(slug), slug).toBeUndefined();
      expect(searchOccupations(OCCUPATIONS, name).map(o => o.slug), slug).not.toContain(slug);
      expect(JSON.stringify(searchCatalog(name, 20)), slug).not.toContain(`"slug":"${slug}"`);
    }
  });

  it('the services that had to stay are active', () => {
    for (const slug of KEPT) expect(findActiveOccupation(slug)?.slug).toBe(slug);
  });

  it('who looks for the old name finds who does that work now', () => {
    expect(searchCatalog('azulejista', 1)[0]?.items[0].slug).toBe('pedreiro');
    expect(searchCatalog('caça vazamento', 1)[0]?.items[0].slug).toBe('encanador');
  });

  it('the everyday services offered in one tap are all active', () => {
    expect(BASIC_SERVICES.filter(slug => !findActiveOccupation(slug))).toEqual([]);
    expect(BASIC_SERVICES).toEqual(expect.arrayContaining(KEPT));
  });
});

describe('occupation policies', async () => {
  const policies = await loadPolicies();

  it('has exactly one policy per occupation, the retired ones included', () => {
    expect(Object.keys(policies).sort()).toEqual([...OCCUPATIONS, ...RETIRED_OCCUPATIONS].map(o => o.slug).sort());
  });

  it.each(OCCUPATIONS.map(o => [o.slug]))('%s has a coherent policy', slug => {
    const p = policies[slug];
    // Identity and tax registration are asked of everyone
    expect(p.verification).toContain('documento_selfie');
    expect(p.verification).toContain('cadastro_fiscal');
    expect(new Set(p.verification).size).toBe(p.verification.length);

    if (p.regulated) {
      expect(p.regulatorBody).not.toBe('');
      expect(p.registryName).not.toBe('');
      expect(p.verification).toContain('registro_profissional');
    } else {
      expect(p.registryName).toBe('');
      expect(p.verification).not.toContain('registro_profissional');
    }

    // Background checks only where the job justifies them, and always for minors
    expect(p.verification.includes('antecedentes')).toBe(p.backgroundCheck);
    if (p.audienceMinors) expect(p.backgroundCheck).toBe(true);

    // Domestic work happens in the client's home
    if (p.laborLock) expect(p.locations).toContain('domicilio');

    // An unchecked legal basis cannot be marked as checked
    if (p.regulated && p.legalBasis === '') expect(p.confidence).toBe('a_confirmar');

    // "conferido" means a source was checked: a policy with no source cannot claim it
    if (p.confidence === 'conferido') expect(p.sources.length).toBeGreaterThan(0);

    expect(p.priceUnits.length).toBeGreaterThan(0);
    expect(p.locations.length).toBeGreaterThan(0);
    expect(p.notes.length).toBeLessThanOrEqual(240);
    expect(p.notes).not.toMatch(/só (por )?assinatura|: assinatura\.|plano pro\b/i);
    for (const url of p.sources) expect(url).toMatch(/^https?:\/\//);
  });

  it('keeps medical councils out of commissions and rating rankings', () => {
    const medical = Object.entries(policies).filter(([, p]) => /^CFM(\/|$)/.test(p.regulatorBody));
    expect(medical.length).toBeGreaterThan(20);
    for (const [slug, p] of medical) {
      // Never a commission; a practice under legal doubt may wait for advice instead of a subscription
      expect(p.billing, slug).not.toBe('comissao_primeiro_servico');
      expect(p.ratingRanking, slug).toBe(false);
    }
  });

  it('applies the domestic-work lock to housekeeping and home care', () => {
    for (const slug of ['diarista', 'cuidador-de-idosos', 'baba']) {
      const occupation = findOccupation(slug);
      if (occupation) expect(policies[slug].laborLock, slug).toBe(true);
    }
  });
});

describe('searchOccupations', () => {
  it('finds occupations by popular synonym, ignoring accents and case', () => {
    expect(searchOccupations(OCCUPATIONS, 'faxina').length).toBeGreaterThan(0);
    expect(searchOccupations(OCCUPATIONS, 'ELETRICISTA')[0]?.name).toMatch(/eletricista/i);
    expect(searchOccupations(OCCUPATIONS, 'cardiologia').map(o => o.name).join(' ')).toMatch(/Cardiolog/);
  });

  it('ranks an exact name first', () => {
    const [first] = searchOccupations(OCCUPATIONS, 'Encanador');
    expect(first?.name).toBe('Encanador');
  });

  it('ignores one-letter queries and caps results', () => {
    expect(searchOccupations(OCCUPATIONS, 'a')).toEqual([]);
    expect(searchOccupations(OCCUPATIONS, 'de', 5).length).toBeLessThanOrEqual(5);
  });
});
