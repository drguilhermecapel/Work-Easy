import React, { Suspense } from 'react';
import { Link } from 'react-router-dom';
import type { Occupation } from '../../catalog/types';
import { SearchExits } from '../../catalog/useLexicalEngine';
import { features } from '../../config/features';
import { busca } from '../../copy/cliente/busca';
import { pedido as t } from '../../copy/cliente/pedido';
import { lazyPiece } from '../../lib/lazyPiece';
import { phraseState } from '../../lib/requestEntry';
import { SUGGESTIONS, type useServiceSearch } from '../../pages/cliente/useServiceSearch';
import SearchOffline from '../catalog/SearchOffline';
import OptionButton from '../ui/OptionButton';
import { simpleInput } from '../ui/classes';

const ServiceGuess = lazyPiece(() => import('./ServiceGuess'));

/**
 * "O que você precisa?" (plan SC-05): the person writes in their own words and touches one of up to 3 services. The
 * tap answers the question by itself (`onPick`); with no service for the words, the ways out of the search show.
 */
const ServiceQuestion: React.FC<{
  query: string;
  /** The field shows the name of the service that a link brought, not words of the person. */
  named: boolean;
  chosen: Occupation | undefined;
  search: ReturnType<typeof useServiceSearch>;
  /** Signed in: the assistant may give a second opinion (plan SC-13). */
  accountId: string | undefined;
  missingId?: string;
  onType: (text: string) => void;
  onPick: (occupationSlug: string, question?: string) => void;
}> = ({ query, named, chosen, search, accountId, missingId, onType, onPick }) => {
  const { engine, loading, failed, prime, matches, typed, ride, work } = search;
  // The answer is always one of the options, also when the assistant gave it
  const options = chosen && !matches.includes(chosen) ? [chosen, ...matches].slice(0, SUGGESTIONS) : matches;
  const empty = matches.length === 0;
  const lost = failed && empty;
  const fieldId = options.length === 0 ? missingId : undefined;
  return (
    <div className="space-y-4">
      <input
        id="pedido-oque"
        type="text"
        aria-label={t.oQue}
        aria-invalid={fieldId ? true : undefined}
        aria-describedby={fieldId}
        autoComplete="off"
        enterKeyHint="next"
        placeholder={t.oQueAjuda}
        className={simpleInput}
        value={query}
        onFocus={event => {
          prime();
          if (named) event.currentTarget.select();
        }}
        onChange={event => onType(event.target.value)}
      />
      {/* Who asks for a ride finds it before the services that share the word */}
      {typed && !chosen && (lost ? (
        <SearchOffline waiting={loading} onRetry={prime} />
      ) : (
        <Suspense fallback={null}>
          <SearchExits query={query} ride={ride} work={work} empty={empty && !loading} />
        </Suspense>
      ))}
      {options.length > 0 && (
        <ul aria-label={t.opcoes} aria-describedby={missingId} className="space-y-2">
          {options.map(item => (
            <li key={item.slug}>
              <OptionButton selected={item === chosen} onClick={() => onPick(item.slug)}>
                {item.name}
              </OptionButton>
            </li>
          ))}
        </ul>
      )}
      {typed && !chosen && (!empty || ride || work) && (
        <Link to="/categorias" state={phraseState(query)} className="inline-flex min-h-11 items-center text-base text-primary underline">
          {empty ? busca.all : t.nenhumServe}
        </Link>
      )}
      <p role="status" className={typed && empty && loading && !lost ? 'text-base text-gray-600' : 'sr-only'}>
        {chosen ? t.escolhido(chosen.name) : !empty ? t.opcoes : typed && loading && !lost ? t.procurando : ''}
      </p>
      {features.aiAssistInBuild && accountId && engine && typed && !chosen && !ride && !work && !engine.isSure(query) && (
        <Suspense fallback={null}>
          <ServiceGuess accountId={accountId} phrase={query} onPick={onPick} />
        </Suspense>
      )}
    </div>
  );
};

export default ServiceQuestion;
