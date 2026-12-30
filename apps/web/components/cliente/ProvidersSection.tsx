import React, { useState } from 'react';
import { profissionais as t } from '../../copy/cliente/profissionais';
import { useAsync } from '../../lib/useAsync';
import { RADIUS_OPTIONS_KM, SEARCH_PAGE_SIZE, searchProviders, type ProviderSummary, type SearchScope } from '../../services/discovery';
import { listNeighborhoods } from '../../services/neighborhoods';
import DistrictField from '../address/DistrictField';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import { simpleSecondaryButton } from '../ui/classes';
import ProviderCard from './ProviderCard';

/** Below this, the screen offers to look in more places. */
const FEW = 3;
const DEFAULT_RADIUS_KM = 10;

const SCOPES: ReadonlyArray<{ value: SearchScope; label: string }> = [
  { value: 'any', label: t.tantoFaz },
  { value: 'place', label: t.umBairro },
  { value: 'radius', label: t.perto },
];

/**
 * Who offers the service (search_providers), used with a backend only. It is extra help on the page, so it shows
 * up only when there is someone to show: while it loads, with nobody anywhere, or when the first read fails, the page
 * is the request button above it (DD237). Where to look is a choice of this list alone (DD252): it starts at "Tanto
 * faz", and a place with nobody, or with few, always offers the way to more people.
 */
const ProvidersSection: React.FC<{ occupationSlug: string }> = ({ occupationSlug }) => {
  const [limit, setLimit] = useState(SEARCH_PAGE_SIZE);
  const [scope, setScope] = useState<SearchScope>('any');
  const [radius, setRadius] = useState(DEFAULT_RADIUS_KM);
  const [place, setPlace] = useState<{ id: string; known?: string }>({ id: '' });
  const [asked, setAsked] = useState(false);
  const districts = useAsync(() => (asked ? listNeighborhoods() : Promise.resolve(undefined)), `ocupacao-bairros:${asked}`);

  // Until the place is chosen, everybody
  const applied: SearchScope = place.id ? scope : 'any';
  const filter = `${occupationSlug}:${applied}:${place.id}:${applied === 'radius' ? radius : ''}`;
  const providers = useAsync(
    () => searchProviders({ occupation: occupationSlug, neighborhoodId: place.id, limit, scope: applied, radiusKm: applied === 'radius' ? radius : undefined }),
    `${filter}:${limit}`,
  );

  // What was on the screen stays there while more is read, but never as the answer of another choice
  const [last, setLast] = useState<{ filter: string; list: ProviderSummary[] }>({ filter: '', list: [] });
  if (providers.data && providers.data !== last.list) setLast({ filter, list: providers.data });
  const list = providers.data ?? (providers.loading || last.filter === filter ? last.list : []);
  const [someone, setSomeone] = useState(false);
  if (!someone && list.length > 0) setSomeone(true);
  if (!someone) return null;

  const placeName = districts.data?.find(item => item.id === place.id)?.name ?? '';
  const answered = !!providers.data;
  const few = answered && applied !== 'any' && list.length < FEW;
  const wider = applied === 'radius' ? RADIUS_OPTIONS_KM.find(km => km > radius) : DEFAULT_RADIUS_KM;
  const nobody = applied === 'radius' ? t.ninguemPerto(placeName, radius) : t.ninguemBairro(placeName);

  const look = (next: SearchScope, km = radius) => {
    setScope(next);
    setRadius(km);
    setLimit(SEARCH_PAGE_SIZE);
    if (next !== 'any') setAsked(true);
  };

  return (
    <section aria-labelledby="ocupacao-profissionais" className="space-y-4">
      <h2 id="ocupacao-profissionais" className="text-lg font-semibold text-gray-800">{t.titulo}</h2>

      <Chips legend={t.onde} options={SCOPES} value={scope} onChange={value => look(value as SearchScope)} />
      {scope !== 'any' && (
        <div className="space-y-4">
          <DistrictField
            id="ocupacao-bairro"
            label={t.bairro}
            optional
            districts={districts.data}
            failed={!!districts.error}
            value={place.id}
            known={place.known}
            onChange={(id, known) => {
              setPlace({ id, known });
              setLimit(SEARCH_PAGE_SIZE);
            }}
          />
          <ErrorAlert error={districts.error} withAction onRetry={districts.reload} />
          {scope === 'radius' && (
            <Chips
              legend={t.distancia}
              options={RADIUS_OPTIONS_KM.map(km => ({ value: String(km), label: t.km(km) }))}
              value={String(radius)}
              onChange={value => look('radius', Number(value))}
            />
          )}
          {!place.id && <p className="text-base text-gray-700">{t.escolhaBairro}</p>}
        </div>
      )}

      <ErrorAlert error={providers.error} withAction onRetry={providers.reload} />
      <p role="status" className={few ? 'text-base text-gray-700' : 'sr-only'}>
        {!answered ? '' : list.length === 0 ? nobody : few ? t.poucos : t.achamos(list.length, list.length >= limit)}
      </p>

      {list.length > 0 && (
        <ul className="space-y-3" aria-busy={providers.loading}>
          {list.map(p => <ProviderCard key={p.provider_id} provider={p} />)}
        </ul>
      )}

      {few && (
        <div className="space-y-3">
          <Button variant="simpleSecondary" onClick={() => look('any')}>{t.verTodos}</Button>
          {wider && <Button variant="simpleSecondary" onClick={() => look('radius', wider)}>{t.ampliar(wider)}</Button>}
        </div>
      )}

      {list.length >= limit && (
        <button type="button" className={simpleSecondaryButton} onClick={() => setLimit(l => l + SEARCH_PAGE_SIZE)} disabled={providers.loading}>
          {t.verMais}
        </button>
      )}
    </section>
  );
};

export default ProvidersSection;
