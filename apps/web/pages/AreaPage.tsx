import React from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { findArea } from '../catalog';
import { groupFamilies } from '../catalog/groups.mjs';
import { askedByRequest } from '../catalog/rideDrivers.mjs';
import { CATEGORIES_TITLE, SECTION, areaMeta } from '../catalog/prose.mjs';
import { MOCK_PROVIDERS } from '../constants';
import { filterProviders } from '../utils/search';
import { backendEnabled } from '../lib/supabase';
import { BackLink, HEADING, PAGE, Paragraph, ServiceGroup } from '../components/seo/Prose';
import { phraseState, useTypedPhrase } from '../lib/requestEntry';
import { useDocumentTitle } from '../lib/useDocumentTitle';

/** One area: its services in groups, and nothing else to read (DD237). What each one asks is on its own page. */
const AreaPage: React.FC = () => {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const area = findArea(slug);
  const phrase = useTypedPhrase();
  useDocumentTitle(area ? areaMeta(area, area.occupations.filter(askedByRequest).map(o => o.name)).title : null);
  if (!area) return <Navigate to="/categorias" replace />;

  const services = area.occupations.filter(askedByRequest);
  const selected = params.get('grupo');
  const groups = groupFamilies([...services].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))).sort((a, b) =>
    Number(b.name === selected) - Number(a.name === selected) || a.name.localeCompare(b.name, 'pt-BR'),
  );
  // The fictitious profiles and the health search belong to the demonstration only
  const hasDemoProviders = !backendEnabled && filterProviders(MOCK_PROVIDERS, { categorySlug: area.slug }).length > 0;
  const healthSearch = !backendEnabled && area.slug === 'health';

  return (
    <div className={`${PAGE} min-h-screen`}>
      <BackLink to="/categorias" state={phraseState(phrase)} label={CATEGORIES_TITLE} />
      <header>
        <h1 className={HEADING}>{area.name}</h1>
        <Paragraph text={area.description} />
      </header>

      {(healthSearch || hasDemoProviders) && (
        <div className="flex flex-wrap gap-3">
          {healthSearch && (
            <Link to="/health" className="inline-flex items-center min-h-11 text-sm font-medium bg-teal-50 text-teal-700 px-4 py-2 rounded-full hover:bg-teal-100">
              Buscar profissionais de saúde
            </Link>
          )}
          {hasDemoProviders && (
            <Link to={`/search?category=${encodeURIComponent(area.slug)}`} className="inline-flex items-center min-h-11 text-sm font-medium bg-primary/10 text-secondary px-4 py-2 rounded-full hover:bg-primary/20">
              Ver profissionais de demonstração
            </Link>
          )}
        </div>
      )}

      <div>
        <h2 className="mb-3 text-lg font-semibold text-gray-800">{SECTION.areaServices}</h2>
        <ul className="space-y-2">
          {groups.map(group => (
            <ServiceGroup key={group.key} group={group} open={group.name === selected} />
          ))}
        </ul>
      </div>
    </div>
  );
};

export default AreaPage;
