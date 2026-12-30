import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, MapPin, Star } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { profissionais as t } from '../../copy/cliente/profissionais';
import type { ProviderSummary } from '../../services/discovery';
import Avatar from '../Avatar';
import OtherServices from '../OtherServices';
import { cardClassCompact, simpleSecondaryButton } from '../ui/classes';
import RegistryNote from './RegistryNote';
import { formatPriceRange } from './format';

/** Tags of a card before "+N serviços": the page of the person has them all. */
const SHOWN_SERVICES = 2;

/** One professional in the list of a service: the main work first, then what else they do (DD252). */
const ProviderCard: React.FC<{ provider: ProviderSummary }> = ({ provider: p }) => (
  <li className={`${cardClassCompact} space-y-3`}>
    <div className="flex gap-3">
      <Avatar name={p.display_name} className="w-12 h-12 text-base shrink-0" />
      <div className="min-w-0 space-y-1 text-base text-gray-600">
        <p className="font-bold text-gray-900 break-words">{p.display_name}</p>
        {p.main_occupation && (
          <p className="font-semibold text-gray-800">{t.principal(findOccupation(p.main_occupation)?.name ?? p.main_occupation)}</p>
        )}
        {p.place_name && (
          <p className="flex items-center gap-1">
            <MapPin size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
            <span>{t.distanciaDe(p.place_name, Number(p.distance_km ?? 0))}</span>
          </p>
        )}
        {p.rating_avg !== null && p.rating_count ? (
          <p className="flex items-center gap-1">
            <Star size={16} className="fill-amber-400 text-amber-400" aria-hidden="true" />
            <span>{t.nota(Number(p.rating_avg).toFixed(1).replace('.', ','), p.rating_count)}</span>
          </p>
        ) : null}
        <RegistryNote status={p.registry_status} />
      </div>
    </div>
    <OtherServices services={(p.other_occupations ?? []).map(slug => ({ slug }))} max={SHOWN_SERVICES} />
    {p.bio && <p className="text-base text-gray-600 line-clamp-3 break-words">{p.bio}</p>}
    {p.price_min_cents !== null && (
      <p className="text-base font-semibold text-gray-800">{formatPriceRange(p.price_min_cents, p.price_max_cents, p.unit)}</p>
    )}
    <Link to={`/agendar/${encodeURIComponent(p.slug)}`} className={`${simpleSecondaryButton} no-underline`}>
      <CalendarPlus size={18} aria-hidden="true" /> {t.agendar}
    </Link>
    <Link to={`/p/${encodeURIComponent(p.slug)}`} className="inline-flex min-h-11 items-center text-base text-secondary hover:underline">{t.verPagina}</Link>
  </li>
);

export default ProviderCard;
