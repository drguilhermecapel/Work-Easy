import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { findArea } from '../../catalog';
import type { CatalogMatch } from '../../catalog/search';
import type { Occupation } from '../../catalog/types';

interface Props {
  matches: CatalogMatch[];
  onSelect?: (occupation: Occupation) => void;
  selected?: string;
  /** The simple journey (ui_journeys.cliente): one tap opens the request itself, not the page about the service. */
  toRequest?: boolean;
}

const row = 'flex min-h-11 w-full text-left items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50';

/** A group expands in place. Only an individual occupation can be booked. */
export default function CatalogResults({ matches, onSelect, selected, toRequest = false }: Props) {
  const small = toRequest ? 'text-base' : 'text-xs';
  return (
    <ul aria-label="Serviços encontrados" className={onSelect ? 'space-y-2' : 'grid sm:grid-cols-2 gap-3 items-start'}>
      {matches.map(({ key, name, items, direct }) => {
        const area = findArea(items[0].areaSlug);
        const choices = items.map(item => {
          const label = (
            <span className="min-w-0">
              <span className="block font-medium text-gray-800">{item.name}</span>
              {items.length === 1 && <span className={`block ${small} text-gray-500`}>{area?.name}</span>}
            </span>
          );
          return onSelect ? (
            <button
              key={item.slug}
              type="button"
              aria-label={item.name}
              aria-pressed={selected === item.slug}
              onClick={() => onSelect(item)}
              className={row}
            >
              {label}
            </button>
          ) : (
            <Link key={item.slug} to={toRequest ? `/pedido?servico=${item.slug}` : `/servicos/${item.slug}`} className={row}>
              {label}
              <ChevronRight size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
            </Link>
          );
        });
        return (
          <li key={key} className={`rounded-xl bg-white border border-gray-200 ${toRequest ? 'text-base' : 'text-sm'}`}>
            {items.length === 1 ? choices : (
              <details open={direct} className="group">
                <summary className={row + ' cursor-pointer list-none'}>
                  <span>
                    <span className="font-semibold text-gray-800">{name}</span>
                    <span className={`block ${small} text-gray-500`}>{area?.name} · {items.length} opções</span>
                  </span>
                  <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-secondary group-open:rotate-180" />
                </summary>
                <div className="border-t border-gray-100">{choices}</div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
