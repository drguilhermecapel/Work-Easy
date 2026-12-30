import React, { Suspense } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { findArea, findActiveOccupation } from '../catalog';
import type { Area, Occupation, OccupationPolicy } from '../catalog/types';
import { DEFAULT_CITY, LOCAL_NEIGHBORHOODS } from '../config/neighborhoods';
import type { LocalNeighborhood } from '../config/neighborhoods';
import {
  SECTION, localSeoByPair, localSeoParagraphs, neighborhoodIntro, neighborhoodMeta, occupationSentences, requestHref, rotateNeighbors,
  zoneLabel,
} from '../catalog/prose.mjs';
import seoLocal from '../data/seo-local.json';
import {
  BackLink, Fold, HEADING, LinkList, Notice, OfferLink, PAGE, Paragraph, Paragraphs, PolicySections, ProseSection, RequestButton, RideDriverGate, ServiceLead,
} from '../components/seo/Prose';
import { labelOf } from '../components/seo/launch';
import PageRules from '../components/seo/PageRules';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { HandoffPending } from '../components/HandoffMarks';

// /servicos/:slug/:bairro. The static copy of this page for the launch
// categories is written by scripts/prerender.mjs; this one serves anyone
// navigating inside the app. Both say the same thing (catalog/prose.mjs).

const localPages = localSeoByPair(seoLocal);

const Requirements: React.FC<{
  occupation: Occupation;
  area: Area | undefined;
  neighborhood: LocalNeighborhood;
  policy: OccupationPolicy | undefined;
}> = ({ occupation, area, neighborhood, policy }) => {
  if (!policy) return null;

  return (
    <>
      <Paragraphs texts={neighborhoodIntro({ name: occupation.name, policy, bairro: neighborhood.name, zone: neighborhood.zone, city: DEFAULT_CITY })} />
      <PolicySections
        sentences={occupationSentences(occupation, area, policy)}
        hiringTitle={SECTION.hiringIn(neighborhood.name)}
        requirementsTitle={SECTION.requirementsLocal}
      />
    </>
  );
};

/** One service in one neighborhood: the same simple screen as the service, with the neighborhood already chosen (DD237). */
const OccupationNeighborhoodPage: React.FC = () => {
  const { slug, bairro } = useParams();
  const occupation = findActiveOccupation(slug);
  const neighborhood = LOCAL_NEIGHBORHOODS.find(n => n.slug === bairro && n.city === DEFAULT_CITY);
  useDocumentTitle(
    occupation && neighborhood
      ? neighborhoodMeta({ label: labelOf(occupation), bairro: neighborhood.name, zone: neighborhood.zone, city: DEFAULT_CITY, units: '', places: '' }).title
      : null,
  );

  if (!occupation) return <Navigate to="/categorias" replace />;
  if (!neighborhood) return <Navigate to={`/servicos/${occupation.slug}`} replace />;
  if (occupation.slug !== slug) return <Navigate to={`/servicos/${occupation.slug}/${neighborhood.slug}`} replace />;

  const area = findArea(occupation.areaSlug);
  const base = `/servicos/${occupation.slug}`;
  const neighbors = rotateNeighbors(
    LOCAL_NEIGHBORHOODS.filter(n => n.zone === neighborhood.zone),
    neighborhood.slug,
  );
  const localPage = localPages.get(`${occupation.slug}/${neighborhood.slug}`);

  return (
    <RideDriverGate slug={occupation.slug}>
      <div className={`${PAGE} min-h-screen`}>
        <BackLink to={base} label={occupation.name} />
        <header>
          <h1 className={HEADING}>
            {occupation.name} em {neighborhood.name}
          </h1>
          <Paragraph text={`${neighborhood.zone ? `${zoneLabel(neighborhood.zone)}, ` : ''}${DEFAULT_CITY}`} />
          <ServiceLead slug={occupation.slug} />
        </header>
        <RequestButton occupation={occupation} to={requestHref(occupation.slug, neighborhood.slug)} />

        <Fold title={SECTION.serviceDetails}>
          <Suspense
            fallback={
              <div role="status" className="text-base text-gray-600">
                Carregando regras deste serviço…
                <HandoffPending />
              </div>
            }
          >
            <PageRules areaSlug={occupation.areaSlug}>
              {rules => <Requirements occupation={occupation} area={area} neighborhood={neighborhood} policy={rules[occupation.slug]} />}
            </PageRules>
          </Suspense>

          {localPage && (
            <ProseSection title={SECTION.localEvidence}>
              <Paragraphs texts={localSeoParagraphs(localPage)} />
            </ProseSection>
          )}

          {neighbors.length > 0 && (
            <ProseSection title={SECTION.otherNeighborhoods(occupation.name)}>
              <LinkList links={neighbors.map(n => ({ to: `${base}/${n.slug}`, label: `${occupation.name} em ${n.name}` }))} />
            </ProseSection>
          )}

          {area && (
            <ProseSection title={SECTION.seeAlso}>
              <LinkList links={[{ to: `/categorias/${area.slug}`, label: `Todos os serviços de ${area.name}` }]} />
            </ProseSection>
          )}
          <Notice />
        </Fold>

        <OfferLink slug={occupation.slug} />
      </div>
    </RideDriverGate>
  );
};

export default OccupationNeighborhoodPage;
