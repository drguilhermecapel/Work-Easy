import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ChevronLeft, ClipboardList, MapPin } from 'lucide-react';
import type { Family } from '../../catalog/groups.mjs';
import { NOTICE, RIDES_CLOSED, RULE_NOTE, SECTION, SERVICE_LEAD, groupByZone } from '../../catalog/prose.mjs';
import type { OccupationSentences, ProseNeighborhood } from '../../catalog/prose.mjs';
import { RIDE_DRIVERS } from '../../catalog/rideDrivers.mjs';
import type { Occupation } from '../../catalog/types';
import { phraseState, requestWorks, useServiceHref, useTypedPhrase } from '../../lib/requestEntry';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { useRidesShown } from '../../lib/useRidesShown';
import PageStatus from '../PageStatus';
import FoldRow from '../ui/FoldRow';
import RowLink from '../ui/RowLink';
import { cardClassRoomy, simpleButton } from '../ui/classes';

// Building blocks of the four SEO routes (categories, area, occupation, occupation x neighborhood).
// scripts/prerender.mjs writes the same sections as static HTML, with the same sentences and class
// names, so what a crawler reads in the HTML is still on the page after React mounts
// (test/seo/hydration-parity.test.tsx compares the two).
//
// Since DD237 each of them is a simple screen: a name, one sentence and one button (or one list). What the law and
// the policies say about the service stays on the page, folded: Fold.

/** The column of these routes, the same as the Home. */
export const PAGE = 'mx-auto w-full max-w-xl space-y-6 px-4 py-6';
export const HEADING = 'text-2xl md:text-3xl font-bold text-gray-800';

/** One way back instead of a trail. */
export const BackLink: React.FC<{ to: string; label: string; state?: object }> = ({ to, label, state }) => (
  <nav aria-label="Voltar">
    <Link to={to} state={state} className="inline-flex min-h-11 items-center gap-1 text-base text-secondary hover:underline">
      <ChevronLeft size={20} aria-hidden="true" />
      {label}
    </Link>
  </nav>
);

/**
 * Who drives is called on /corridas and registers on /motorista, never by a request. While the network takes no rides,
 * the page says so and has nothing to tap; while the site has no rides (DD238), there is no page (RideDriverGate).
 */
const useDrives = (slug: string): 'no' | 'closed' | 'open' => {
  const rides = useRideNetwork();
  if (!RIDE_DRIVERS.has(slug)) return 'no';
  return rides.open ? 'open' : 'closed';
};

/** Around the page of a service: the page about who drives exists only while the rides are part of the site. */
export const RideDriverGate: React.FC<{ slug: string; children: React.ReactNode }> = ({ slug, children }) => {
  const { shown, loading } = useRidesShown();
  if (!RIDE_DRIVERS.has(slug) || shown) return children;
  return loading ? <PageStatus variant="skeleton" /> : <Navigate to="/categorias" replace />;
};

export const ServiceLead: React.FC<{ slug: string }> = ({ slug }) => <Paragraph text={useDrives(slug) === 'closed' ? RIDES_CLOSED : SERVICE_LEAD} />;

/** The one action of a service page. Where a request has nobody to take it, the demo search takes its place. */
export const RequestButton: React.FC<{ occupation: Occupation; to: string }> = ({ occupation: { slug, name }, to }) => {
  const drives = useDrives(slug);
  if (drives === 'closed') return null;
  const className = `${simpleButton} no-underline`;
  if (drives === 'open') return <Link to="/corridas" className={className}>Pedir uma corrida</Link>;
  return requestWorks() ? (
    <Link to={to} className={className}>Pedir este serviço</Link>
  ) : (
    <Link to={`/search?q=${encodeURIComponent(name)}`} className={className}>Procurar profissionais</Link>
  );
};

/** For who came here to work, after everything else. */
export const OfferLink: React.FC<{ slug: string }> = ({ slug }) => {
  const drives = useDrives(slug);
  if (drives === 'closed') return null;
  return (
    <div>
      <Link
        to={drives === 'open' ? '/motorista' : `/register-provider?ocupacao=${encodeURIComponent(slug)}`}
        className="inline-flex min-h-11 items-center text-base text-secondary hover:underline"
      >
        {drives === 'open' ? 'Quero dirigir' : 'Ofereço este serviço'}
      </Link>
    </div>
  );
};

/** What only some people read: closed until it is tapped, and in the page all the same. */
export const Fold: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <details>
    <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-primary">{title}</summary>
    <div className="space-y-4 pt-2">{children}</div>
  </details>
);

export const Paragraph: React.FC<{ text: string }> = ({ text }) => <p className="text-base text-gray-700">{text}</p>;

export const Paragraphs: React.FC<{ texts: readonly string[] }> = ({ texts }) => (
  <>
    {texts.map((text, index) => (
      <Paragraph key={`${index}-${text}`} text={text} />
    ))}
  </>
);

export const ProseSection: React.FC<{ title: string; icon?: React.ReactNode; children: React.ReactNode }> = ({ title, icon, children }) => (
  <section className={`${cardClassRoomy} space-y-3`}>
    <h2 className="font-bold text-gray-800 flex items-center gap-2">
      {icon}
      {title}
    </h2>
    {children}
  </section>
);

export const LinkList: React.FC<{ links: ReadonlyArray<{ to: string; label: string }> }> = ({ links }) => (
  <ul className="list-disc pl-5 space-y-1 text-base text-gray-800">
    {links.map(item => (
      <li key={item.to}>
        <Link to={item.to} className="inline-flex min-h-11 items-center text-secondary hover:underline">
          {item.label}
        </Link>
      </li>
    ))}
  </ul>
);

/** The notice that closes every static page; the service routes show it at the end of the folded text. */
export const Notice: React.FC = () => <Paragraph text={NOTICE} />;

/** How it is hired, what is asked of the professional, whether the profession is regulated: the three sections of a service page. */
export const PolicySections: React.FC<{
  sentences: OccupationSentences;
  hiringTitle: string;
  requirementsTitle: string;
  /** Sources the policy cites, listed under the regulation section. */
  sources?: readonly string[];
}> = ({ sentences, hiringTitle, requirementsTitle, sources = [] }) => (
  <>
    <ProseSection title={hiringTitle} icon={<MapPin size={18} className="text-primary" />}>
      <Paragraphs texts={sentences.hiring} />
    </ProseSection>

    <ProseSection title={requirementsTitle} icon={<ClipboardList size={18} className="text-primary" />}>
      <Paragraph text={RULE_NOTE} />
      {sentences.steps.length > 0 && (
        <>
          <Paragraph text={sentences.stepsLead} />
          <ul className="list-disc pl-5 space-y-1 text-base text-gray-800">
            {sentences.steps.map(step => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </>
      )}
      <Paragraphs texts={sentences.requirements} />
    </ProseSection>

    <ProseSection title={SECTION.regulation}>
      <Paragraphs texts={sentences.regulation} />
      {sources.length > 0 && (
        <details className="text-base text-gray-600">
          <summary className="min-h-11 cursor-pointer py-2">Fontes consultadas</summary>
          <ul className="mt-2 space-y-1 break-all">
            {sources.map(url => (
              <li key={url}>
                <a href={url} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 max-sm:py-3.75 text-secondary hover:underline">
                  {url}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </ProseSection>
  </>
);

/** Links from an occupation to its neighborhood pages, by zone. */
export const NeighborhoodLinks: React.FC<{ name: string; base: string; bairros: readonly ProseNeighborhood[] }> = ({ name, base, bairros }) => (
  <ProseSection title={SECTION.byNeighborhood(name)}>
    {groupByZone(bairros).map(group => (
      <React.Fragment key={group.zone}>
        <h3 className="text-base font-semibold text-gray-700">{group.label}</h3>
        <LinkList links={group.items.map(n => ({ to: `${base}/${n.slug}`, label: `${name} em ${n.name}` }))} />
      </React.Fragment>
    ))}
  </ProseSection>
);

export const rowCard = 'rounded-xl border border-gray-200 bg-white';
export const rowItem = 'border-t border-gray-100';

/**
 * The services of a family; a family of one is the service itself, without a tap to open it. In the running app a
 * service opens its request; the static page links to the page about it, which is what a search engine follows.
 */
export const ServiceGroup: React.FC<{ group: Family<Occupation>; open?: boolean }> = ({ group, open }) => {
  const hrefOf = useServiceHref();
  const state = phraseState(useTypedPhrase());
  const service = ({ slug, name }: Occupation) => <RowLink to={hrefOf(slug)} state={state} label={name} />;
  return (
    <li className={rowCard}>
      {group.items.length === 1 ? service(group.items[0]) : (
        <FoldRow title={group.name} open={open}>
          <ul>
            {group.items.map(o => <li key={o.slug} className={rowItem}>{service(o)}</li>)}
          </ul>
        </FoldRow>
      )}
    </li>
  );
};
