import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Occupation } from '../../catalog/types';
import { SearchExits, type LexicalSearchState } from '../../catalog/useLexicalEngine';
import { busca } from '../../copy/cliente/busca';
import { phraseState, useServiceHref } from '../../lib/requestEntry';
import { useRidesShown } from '../../lib/useRidesShown';
import Button from '../ui/Button';
import RowLink from '../ui/RowLink';
import { simpleSecondaryButton } from '../ui/classes';
import SearchOffline from './SearchOffline';
import SearchStatus from './SearchStatus';

const FIRST = 3;
const MORE = 10;

interface Props {
  query: string;
  services: Occupation[];
  /** On /categorias, where the list of everything is one step back: clears the words. Elsewhere the way there is a link. */
  onAll?: () => void;
}

const AllServices: React.FC<{ query: string }> = ({ query }) => (
  <Link to="/categorias" state={phraseState(query)} className={`${simpleSecondaryButton} no-underline`}>{busca.all}</Link>
);

/** At most 3 services, then 10 more at a time; after the last one, the way to all of them. */
const Answers: React.FC<Props> = ({ query, services, onAll }) => {
  const hrefOf = useServiceHref();
  const list = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(FIRST);
  const state = phraseState(query);

  // The button that was tapped goes down or away: the focus goes on to the first of the new ones
  useEffect(() => {
    if (shown > FIRST) list.current?.children[shown - MORE]?.querySelector('a')?.focus();
  }, [shown]);

  return (
    <section aria-labelledby="servicos-achados" className="space-y-3">
      <h2 id="servicos-achados" className="text-lg font-semibold text-gray-800">{busca.answers}</h2>
      <ul ref={list} aria-label={busca.found} className="space-y-2">
        {services.slice(0, shown).map(({ slug, name }) => (
          <li key={slug} className="rounded-xl border border-gray-200 bg-white">
            <RowLink to={hrefOf(slug)} state={state} label={name} />
          </li>
        ))}
      </ul>
      {services.length > shown ? (
        <Button variant="simpleSecondary" onClick={() => setShown(shown + MORE)}>{busca.more}</Button>
      ) : onAll ? (
        <Button variant="simpleSecondary" onClick={onAll}>{busca.all}</Button>
      ) : (
        <AllServices query={query} />
      )}
    </section>
  );
};

/**
 * What /search and /categorias answer on the simple journey: the way to the rides when the phrase asks for one, the
 * services one by one, or the ways out when there is none.
 */
const ServiceAnswers: React.FC<Props & { lexical: LexicalSearchState }> = ({ query, services, onAll, lexical }) => {
  const { engine, waiting, failed, prime } = lexical;
  const { shown } = useRidesShown();
  const ride = shown && (engine?.isRide(query) ?? false);
  const work = engine?.isWork(query) ?? false;
  // On /categorias she is still typing: "preciso de uma" is half a phrase, not a search with no result
  const empty = services.length === 0 && !waiting && (!onAll || (engine?.saysWhat(query) ?? true));
  // The old search answers in its place, but "minha pia está vazando" says nothing to it
  if (failed && services.length === 0) return <SearchOffline waiting={waiting} onRetry={prime} />;
  return (
    <div className="space-y-4">
      <Suspense fallback={null}>
        <SearchExits query={query} ride={ride} work={work} empty={empty} listBelow={!!onAll} />
      </Suspense>
      {!empty && <SearchStatus waiting={waiting} services={services.slice(0, FIRST)} />}
      {services.length > 0 && <Answers key={query} query={query} services={services} onAll={onAll} />}
      {(ride || work) && empty && !onAll && <AllServices query={query} />}
    </div>
  );
};

export default ServiceAnswers;
