import React, { Suspense } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { findArea, findActiveOccupation } from '../catalog';
import { askedByRequest } from '../catalog/rideDrivers.mjs';
import type { Area, Occupation, OccupationPolicy } from '../catalog/types';
import {
  LAUNCH_AREA_SLUGS,
  SECTION,
  introSentences,
  occupationMeta,
  occupationSentences,
  relatedWindow,
  requestHref,
  scopeNote,
} from '../catalog/prose.mjs';
import { MOCK_PROVIDERS } from '../constants';
import ProviderCard from '../components/ProviderCard';
import { filterProviders } from '../utils/search';
import { features } from '../config/features';
import ProvidersSection from '../components/cliente/ProvidersSection';
import {
  BackLink,
  Fold,
  HEADING,
  LinkList,
  NeighborhoodLinks,
  Notice,
  OfferLink,
  PAGE,
  Paragraph,
  Paragraphs,
  PolicySections,
  ProseSection,
  RequestButton,
  RideDriverGate,
  ServiceLead,
} from '../components/seo/Prose';
import { LAUNCH_NEIGHBORHOODS, labelOf } from '../components/seo/launch';
import PageRules from '../components/seo/PageRules';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { HandoffPending } from '../components/HandoffMarks';

// The text and the links of this page are the ones scripts/prerender.mjs writes into the static HTML
// (catalog/prose.mjs), so nothing a crawler read there is missing once React takes over.

const PolicyDetails: React.FC<{ occupation: Occupation; area: Area | undefined; policy: OccupationPolicy | undefined }> = ({ occupation, area, policy }) => {
  if (!policy) return null;
  const note = scopeNote(policy);

  return (
    <>
      {note && <Paragraph text={note} />}
      <PolicySections
        sentences={occupationSentences(occupation, area, policy)}
        hiringTitle={SECTION.hiring}
        requirementsTitle={SECTION.requirements}
        sources={policy.sources}
      />
    </>
  );
};

/** One service: its name, one sentence and one button (DD237). Who offers it appears when there is someone. */
const OccupationPage: React.FC = () => {
  const { slug } = useParams();
  const occupation = findActiveOccupation(slug);
  useDocumentTitle(occupation ? occupationMeta({ label: labelOf(occupation), name: occupation.name, units: '', places: '' }).title : null);
  if (!occupation) return <Navigate to="/categorias" replace />;
  // A service that was merged opens the main one, at its own address (DD253)
  if (occupation.slug !== slug) return <Navigate to={`/servicos/${occupation.slug}`} replace />;

  const area = findArea(occupation.areaSlug);
  const bairros = area && LAUNCH_AREA_SLUGS.includes(area.slug) ? LAUNCH_NEIGHBORHOODS : [];
  const listed = area?.occupations.filter(o => o.slug === occupation.slug || askedByRequest(o)) ?? [];
  const related = relatedWindow(listed, listed.findIndex(o => o.slug === occupation.slug));

  return (
    <RideDriverGate slug={occupation.slug}>
      <div className={`${PAGE} min-h-screen`}>
        {area && <BackLink to={`/categorias/${area.slug}`} label={area.name} />}
        <header>
          <h1 className={HEADING}>{occupation.name}</h1>
          <ServiceLead slug={occupation.slug} />
        </header>
        <RequestButton occupation={occupation} to={requestHref(occupation.slug)} />

        {features.backendEnabled ? <ProvidersSection key={occupation.slug} occupationSlug={occupation.slug} /> : <DemoProviders occupation={occupation} />}

        <Fold title={SECTION.serviceDetails}>
          <Paragraphs texts={introSentences(occupation, area)} />
          <Suspense
            fallback={
              <div role="status" className="text-base text-gray-600">
                Carregando regras deste serviço…
                <HandoffPending />
              </div>
            }
          >
            <PageRules areaSlug={occupation.areaSlug}>
              {rules => <PolicyDetails occupation={occupation} area={area} policy={rules[occupation.slug]} />}
            </PageRules>
          </Suspense>
          {bairros.length > 0 && <NeighborhoodLinks name={occupation.name} base={`/servicos/${occupation.slug}`} bairros={bairros} />}
          {area && related.length > 0 && (
            <ProseSection title={SECTION.related(occupation.family)}>
              <LinkList links={related.map(o => ({ to: `/servicos/${o.slug}`, label: o.name }))} />
            </ProseSection>
          )}
          <Notice />
        </Fold>

        <OfferLink slug={occupation.slug} />
      </div>
    </RideDriverGate>
  );
};

/** The fictitious profiles of the demonstration (no backend). */
const DemoProviders: React.FC<{ occupation: Occupation }> = ({ occupation }) => {
  const terms = [occupation.name, ...occupation.synonyms];
  const providers = MOCK_PROVIDERS.filter(p => terms.some(query => filterProviders([p], { query }).length > 0));
  if (providers.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-gray-800">Profissionais de demonstração</h2>
      <div className="grid gap-4">
        {providers.map(p => (
          <ProviderCard key={p.id} provider={p} />
        ))}
      </div>
    </section>
  );
};

export default OccupationPage;
