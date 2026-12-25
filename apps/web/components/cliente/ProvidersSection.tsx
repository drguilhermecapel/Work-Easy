import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Star } from 'lucide-react';
import { useAsync } from '../../lib/useAsync';
import { listNeighborhoods } from '../../services/neighborhoods';
import { SEARCH_PAGE_SIZE, searchProviders } from '../../services/discovery';
import Avatar from '../Avatar';
import ErrorAlert from '../ErrorAlert';
import RegistryNote from './RegistryNote';
import { formatPriceRange } from './format';
import { cardClassCompact, simpleInput, simpleLabel, simpleSecondaryButton } from '../ui/classes';

/** With fewer people than this, the list is short enough to read without a filter. */
const FILTER_FROM = 6;

/**
 * Who offers the service (search_providers), used with a backend only. It is extra help on the page, so it shows
 * up only when there is someone to show: while it loads, with nobody, or when the read fails, the page is the
 * request button above it (DD237).
 */
const ProvidersSection: React.FC<{ occupationSlug: string }> = ({ occupationSlug }) => {
  const [neighborhoodId, setNeighborhoodId] = useState('');
  const [limit, setLimit] = useState(SEARCH_PAGE_SIZE);

  const providers = useAsync(
    () => searchProviders({ occupation: occupationSlug, neighborhoodId: neighborhoodId || null, limit }),
    `${occupationSlug}:${neighborhoodId}:${limit}`,
  );
  // What was on the screen stays there while more, or another neighborhood, is read
  const [last, setLast] = useState<Awaited<ReturnType<typeof searchProviders>>>([]);
  if (providers.data && providers.data !== last) setLast(providers.data);
  const list = providers.data ?? last;
  const filtered = neighborhoodId !== '';
  const withFilter = filtered || list.length >= FILTER_FROM;
  const neighborhoods = useAsync(() => (withFilter ? listNeighborhoods() : Promise.resolve([])), `neighborhoods:${withFilter}`);

  const zones = useMemo(() => {
    const groups = new Map<string, Array<{ id: string; name: string }>>();
    for (const n of neighborhoods.data ?? []) {
      const zone = n.zone || 'Outros';
      groups.set(zone, [...(groups.get(zone) ?? []), { id: n.id, name: n.name }]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));
  }, [neighborhoods.data]);

  if (list.length === 0 && !filtered) return null;

  return (
    <section aria-labelledby="ocupacao-profissionais" className="space-y-4">
      <h2 id="ocupacao-profissionais" className="text-lg font-semibold text-gray-800">Quem faz este serviço</h2>

      {withFilter && (
        <div>
          <label htmlFor="profissionais-bairro" className={simpleLabel}>Bairro</label>
          <select
            id="profissionais-bairro"
            className={simpleInput}
            value={neighborhoodId}
            onChange={e => {
              setNeighborhoodId(e.target.value);
              setLimit(SEARCH_PAGE_SIZE);
            }}
          >
            <option value="">Todos os bairros</option>
            {zones.map(([zone, items]) => (
              <optgroup key={zone} label={zone}>
                {items.map(n => (
                  <option key={n.id} value={n.id}>{n.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}

      <ErrorAlert error={providers.error} withAction onRetry={providers.reload} />
      {providers.data && list.length === 0 && <p className="text-base text-gray-600">Ninguém neste bairro ainda. Faça o pedido e veja quem responde.</p>}

      {list.length > 0 && (
        <ul className="space-y-3" aria-busy={providers.loading}>
          {list.map(p => (
            <li key={p.provider_id} className={`${cardClassCompact} space-y-3`}>
              <div className="flex gap-3">
                <Avatar name={p.display_name} className="w-12 h-12 text-base shrink-0" />
                <div className="min-w-0 space-y-1 text-base text-gray-600">
                  <p className="font-bold text-gray-900 break-words">{p.display_name}</p>
                  {p.rating_avg !== null && p.rating_count ? (
                    <p className="flex items-center gap-1">
                      <Star size={16} className="fill-amber-400 text-amber-400" aria-hidden="true" />
                      <span>
                        {Number(p.rating_avg).toFixed(1).replace('.', ',')} ({p.rating_count}{' '}
                        {p.rating_count === 1 ? 'avaliação' : 'avaliações'})
                      </span>
                    </p>
                  ) : null}
                  <RegistryNote status={p.registry_status} />
                </div>
              </div>
              {p.bio && <p className="text-base text-gray-600 line-clamp-3 break-words">{p.bio}</p>}
              {p.price_min_cents !== null && (
                <p className="text-base font-semibold text-gray-800">
                  {formatPriceRange(p.price_min_cents, p.price_max_cents, p.unit)}
                </p>
              )}
              <Link to={`/agendar/${encodeURIComponent(p.slug)}`} className={`${simpleSecondaryButton} no-underline`}>
                <CalendarPlus size={18} aria-hidden="true" /> Agendar
              </Link>
              <Link to={`/p/${encodeURIComponent(p.slug)}`} className="inline-flex min-h-11 items-center text-base text-secondary hover:underline">Ver página</Link>
            </li>
          ))}
        </ul>
      )}

      {list.length >= limit && (
        <button type="button" className={simpleSecondaryButton} onClick={() => setLimit(l => l + SEARCH_PAGE_SIZE)} disabled={providers.loading}>
          Ver mais profissionais
        </button>
      )}
    </section>
  );
};

export default ProvidersSection;
