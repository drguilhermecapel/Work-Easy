import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Star } from 'lucide-react';
import { useAsync } from '../../lib/useAsync';
import { SEARCH_PAGE_SIZE, searchProviders } from '../../services/discovery';
import Avatar from '../Avatar';
import ErrorAlert from '../ErrorAlert';
import RegistryNote from './RegistryNote';
import { formatPriceRange } from './format';
import { cardClassCompact, simpleSecondaryButton } from '../ui/classes';

/**
 * Who offers the service (search_providers), used with a backend only. It is extra help on the page, so it shows
 * up only when there is someone to show: while it loads, with nobody, or when the read fails, the page is the
 * request button above it (DD237).
 */
const ProvidersSection: React.FC<{ occupationSlug: string }> = ({ occupationSlug }) => {
  const [limit, setLimit] = useState(SEARCH_PAGE_SIZE);

  const providers = useAsync(
    () => searchProviders({ occupation: occupationSlug, limit }),
    `${occupationSlug}:${limit}`,
  );
  // What was on the screen stays there while more is read
  const [last, setLast] = useState<Awaited<ReturnType<typeof searchProviders>>>([]);
  if (providers.data && providers.data !== last) setLast(providers.data);
  const list = providers.data ?? last;
  if (list.length === 0) return null;

  return (
    <section aria-labelledby="ocupacao-profissionais" className="space-y-4">
      <h2 id="ocupacao-profissionais" className="text-lg font-semibold text-gray-800">Quem faz este serviço</h2>

      <ErrorAlert error={providers.error} withAction onRetry={providers.reload} />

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
