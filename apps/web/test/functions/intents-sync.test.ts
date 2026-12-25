// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { current } from '../../scripts/sync-intents.mjs';
import { MAX_CANDIDATES } from '../../supabase/functions/_shared/assist.ts';
import { INTENT_TERMS } from '../../supabase/functions/_shared/intents.ts';
import { requestCandidates } from '../../supabase/functions/_shared/request-candidates.ts';

// Plan SC-13: the search on the device and the assistant on the server know the same words.
describe('intents of the catalog and of the functions', () => {
  it('are the same (otherwise run: node scripts/sync-intents.mjs)', () => {
    const { expected, written } = current();
    expect(written).toBe(expected);
  });
});

describe('what the assistant may choose from', () => {
  const catalog = [
    ...Object.keys(INTENT_TERMS).map(slug => ({ slug, name: slug.replaceAll('-', ' ') })),
    { slug: 'criador-de-abelhas', name: 'Criador de abelhas' },
  ];

  it('starts with the matches by words, the problem terms included', () => {
    expect(requestCandidates('a torneira fica pingando sem parar', catalog)[0]).toEqual({ slug: 'encanador', name: 'encanador' });
  });

  // The everyday phrases of the hospital companion ("acompanhar no médico"...) passed the therapeutic one, word by word
  it('starts with the service called by its whole name', () => {
    const areas = JSON.parse(readFileSync(new URL('../../catalog/areas.json', import.meta.url), 'utf8')).areas as
      { occupations: { slug: string; name: string; synonyms: string[] }[] }[];
    const text = 'Preciso de Acompanhante terapêutico (AT) para organizar um apartamento de dois quartos.';
    expect(requestCandidates(text, areas.flatMap(area => area.occupations))[0].slug).toBe('acompanhante-terapeutico');
  });

  it('takes whole words for a name, and the longest name that was said', () => {
    const short = [
      { slug: 'ator', name: 'Ator' }, { slug: 'troca-de-reator', name: 'Troca de lâmpada e reator' },
      { slug: 'pintor', name: 'Pintor' }, { slug: 'pintor-de-carros', name: 'Pintor de carros' },
    ];
    expect(requestCandidates('trocar a lâmpada e o reator', short)[0].slug).toBe('troca-de-reator');
    expect(requestCandidates('um pintor de carros', short)[0].slug).toBe('pintor-de-carros');
  });

  it('is never empty: the everyday services complete it, once each', () => {
    for (const text of ['meu quintal virou uma selva', 'blá blá blá']) {
      const slugs = requestCandidates(text, catalog).map(item => item.slug);
      expect(slugs).toContain('diarista');
      expect(new Set(slugs).size).toBe(slugs.length);
      expect(slugs.length).toBeLessThanOrEqual(MAX_CANDIDATES + Object.keys(INTENT_TERMS).length);
      expect(slugs).not.toContain('criador-de-abelhas');
    }
  });
});
