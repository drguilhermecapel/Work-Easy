// Navigation only. The original area slug still loads the right policies and
// the occupation slug remains the only value sent to requests and onboarding.
const categories = [
  ['casa', 'Casa e reformas', ['reformas', 'limpeza', 'eletricista', 'assistencia', 'jardinagem-e-paisagismo', 'arquitetura-e-engenharia', 'imoveis-e-condominios']],
  ['saude', 'Saúde', ['health', 'enfermagem', 'saude-mental', 'odontologia', 'terapias-e-reabilitacao', 'nutricao', 'exames-e-diagnostico']],
  ['cuidados-e-animais', 'Cuidados e animais', ['cuidados', 'pets', 'funerario-e-espiritualidade']],
  ['beleza-e-bem-estar', 'Beleza e bem-estar', ['beleza', 'moda-e-costura', 'terapias-integrativas']],
  ['educacao-e-esportes', 'Educação e esportes', ['aulas', 'esportes']],
  ['eventos-e-alimentacao', 'Eventos e alimentação', ['eventos', 'gastronomia', 'arte-musica-e-cultura']],
  ['tecnologia-e-criacao', 'Tecnologia e criação', ['tecnologia', 'design-e-grafica', 'comunicacao-e-marketing', 'traducao-e-conteudo', 'fotografia-e-video']],
  ['transporte-e-veiculos', 'Transporte e veículos', ['autos', 'transporte-de-passageiros', 'fretes', 'nautica-e-navegacao', 'turismo-e-viagens']],
  ['negocios', 'Negócios e serviços profissionais', ['consultoria', 'juridico', 'contabilidade-e-financas', 'servicos-administrativos', 'seguranca']],
  ['campo-e-industria', 'Campo, indústria e meio ambiente', ['agro-e-rural', 'industria-e-metalurgia', 'ciencias-e-meio-ambiente', 'locacao-de-equipamentos']],
];

export function groupAreas(areas) {
  const bySlug = new Map(areas.map(area => [area.slug, area]));
  const result = categories.map(([slug, name, slugs]) => ({
    slug, name, areas: slugs.map(key => bySlug.get(key)).filter(Boolean),
  })).filter(category => category.areas.length);
  // A partial catalog (e.g. during prerender) must never lose a link.
  const grouped = new Set(result.flatMap(category => category.areas));
  for (const area of areas) {
    if (!grouped.has(area)) result.push({ slug: area.slug, name: area.name, areas: [area] });
  }
  return result;
}

/** Keep the input order: relevance for search, alphabetical for the area page. */
export function groupFamilies(occupations) {
  const groups = new Map();
  for (const occupation of occupations) {
    const name = occupation.family || occupation.name;
    const key = (occupation.areaSlug ?? '') + '/' + name;
    if (!groups.has(key)) groups.set(key, { key, name, items: [] });
    groups.get(key).items.push(occupation);
  }
  return [...groups.values()];
}
