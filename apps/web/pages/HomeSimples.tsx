import React, { Suspense, lazy, useMemo, useState } from 'react';
import { ArrowRight, BriefcaseBusiness, CarFront, ChevronRight, LayoutGrid, MapPin, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { findArea, findOccupation } from '../catalog';
import { searchCatalog, suggestionHref, type CatalogMatch } from '../catalog/search';
import { SearchExits, useLexicalEngine } from '../catalog/useLexicalEngine';
import Button from '../components/ui/Button';
import LargeChoice from '../components/ui/LargeChoice';
import { simpleButton, simpleInput } from '../components/ui/classes';
import { loadPublicSettings } from '../config/features';
import { useAuth } from '../contexts/AuthContext';
import { home as t } from '../copy/cliente/home';
import { rideEntryPath } from '../lib/rideEntry';
import { useAsync } from '../lib/useAsync';
import { backendEnabled } from '../lib/supabase';
import { listMyBookings } from '../services/bookings';
import { listMyRequestSummaries } from '../services/requests';
import { buildServiceList, type ServiceItem } from './cliente/meusServicosList';
import { ongoingItem, shortcutSlugs } from './homeSimplesModel';

// The simple Home of plan SC-03 (ui_journeys.cliente): one question, at most 6 shortcuts of the launch cell,
// the ride shortcut and the work door. Whoever has something going on sees it first. The page never asks the
// device for its position; the city line says what the catalogue covers.

const SUGGESTIONS = 5;

// Plan SC-07: the city question loads on demand; until then the line says what is served.
const CityInterest = lazy(() => import('../components/cliente/CityInterest'));

/** A direct match opens the request of that service; a family opens its list of choices. */
const hrefFor = (match: CatalogMatch): string => (match.direct ? `/pedido?servico=${match.items[0].slug}` : suggestionHref(match));

const actionFor = (item: ServiceItem): string => (item.next ? t.ongoingAction[item.next] : t.ongoingAction[item.kind]);

const Ongoing: React.FC<{ userId: string }> = ({ userId }) => {
  const list = useAsync(async () => {
    const [requests, bookings] = await Promise.all([listMyRequestSummaries(userId), listMyBookings(userId)]);
    return buildServiceList(requests, bookings);
  }, `home-ongoing:${userId}`);
  const item = ongoingItem(list.data ?? []);
  if (!item) return null;
  return (
    <section aria-labelledby="home-ongoing" className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-3">
      <h2 id="home-ongoing" className="text-lg font-bold text-gray-800">
        {t.ongoingTitle}
      </h2>
      <p className="text-base text-gray-700">
        {t.ongoingKinds[item.kind]}: {findOccupation(item.occupationSlug)?.name ?? item.occupationSlug}
      </p>
      <Link to={item.to} className={`${simpleButton} no-underline`}>
        {actionFor(item)}
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
      <Link to="/meus-servicos" className="inline-flex min-h-11 items-center text-base font-semibold text-primary">
        {t.ongoingAll}
      </Link>
    </section>
  );
};

const QuestionSearch: React.FC = () => {
  const navigate = useNavigate();
  const lexical = useLexicalEngine('cliente');
  const { engine, prime } = lexical;
  const [query, setQuery] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(() => searchCatalog(query, SUGGESTIONS, engine), [query, engine]);
  const typed = query.trim().length >= 2;
  const ride = engine?.isRide(query) ?? false;
  const expanded = listOpen && suggestions.length > 0;
  const activeOption = expanded ? suggestions[active] : undefined;

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (suggestions.length === 0) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const from = expanded ? active : -1;
      setActive(from < 0 && step < 0 ? suggestions.length - 1 : (from + step + suggestions.length) % suggestions.length);
      setListOpen(true);
    } else if (e.key === 'Enter' && activeOption) {
      e.preventDefault();
      navigate(hrefFor(activeOption));
    } else if (e.key === 'Escape' && expanded) {
      e.preventDefault();
      setListOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="space-y-3">
      <form
        role="search"
        onSubmit={e => {
          e.preventDefault();
          navigate(`/search?q=${encodeURIComponent(query.trim())}`);
        }}
      >
        <h1 className="mb-3 text-2xl font-bold text-gray-800">
          <label htmlFor="home-pergunta">{t.question}</label>
        </h1>
        <div className="relative">
          <input
            id="home-pergunta"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls="home-sugestoes"
            aria-activedescendant={activeOption ? `home-sugestao-${activeOption.items[0].slug}` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t.placeholder}
            className={`${simpleInput} pl-11`}
            value={query}
            onFocus={prime}
            onChange={e => {
              setQuery(e.target.value);
              setListOpen(true);
              setActive(-1);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              setListOpen(false);
              setActive(-1);
            }}
          />
          <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
        </div>
        <Button type="submit" variant="simple" className="mt-3">
          {t.search}
        </Button>
      </form>
      {expanded && (
        <ul
          id="home-sugestoes"
          role="listbox"
          aria-label={t.suggestions}
          className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg"
          onMouseDown={e => e.preventDefault()}
        >
          {suggestions.map((group, index) => {
            const first = group.items[0];
            return (
              <li key={first.slug} role="presentation">
                <Link
                  id={`home-sugestao-${first.slug}`}
                  role="option"
                  aria-selected={index === active}
                  tabIndex={-1}
                  to={hrefFor(group)}
                  className={`flex min-h-12 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 text-base last:border-b-0 hover:bg-gray-50 ${index === active ? 'bg-gray-100' : ''}`}
                >
                  <span className="font-medium text-gray-800">{group.direct ? first.name : group.name}</span>
                  <span className="text-right text-sm text-gray-500">{findArea(first.areaSlug)?.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {lexical.on && typed && (
        <Suspense fallback={null}>
          <SearchExits query={query} ride={ride} empty={suggestions.length === 0 && !lexical.loading} />
        </Suspense>
      )}
    </div>
  );
};

const HomeSimples: React.FC = () => {
  const auth = useAuth();
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const shortcuts = shortcutSlugs(settings.data?.featuredOccupations ?? []);
  const userId = auth.mode === 'backend' && auth.session ? auth.authUser?.id : undefined;

  return (
    <div className="mx-auto w-full max-w-xl space-y-6 px-4 py-6">
      {userId && <Ongoing userId={userId} />}
      <QuestionSearch />

      {shortcuts.length > 0 && (
        <section aria-labelledby="home-atalhos" className="space-y-2">
          <h2 id="home-atalhos" className="text-lg font-semibold text-gray-800">
            {t.shortcutsTitle}
          </h2>
          <ul className="grid grid-cols-2 gap-3">
            {shortcuts.map(slug => (
              <li key={slug}>
                <Link
                  to={`/pedido?servico=${slug}`}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-base font-semibold text-gray-800 hover:border-primary"
                >
                  {findOccupation(slug)?.name}
                  <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-gray-500" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-3">
        <LargeChoice to={rideEntryPath('')} icon={<CarFront size={24} />} label={t.ride} description={t.rideHint} />
        <LargeChoice to="/para-profissionais" icon={<BriefcaseBusiness size={24} />} label={t.work} />
      </div>

      <Link to="/categorias" className="flex min-h-12 items-center gap-2 text-base font-semibold text-primary">
        <LayoutGrid size={20} aria-hidden="true" />
        {t.all}
      </Link>

      {/* The served area, said as what it is: the catalogue covers one city. Never the device's position. */}
      <div className="space-y-1 text-base text-gray-600">
        <p className="flex items-center gap-2">
          <MapPin size={16} aria-hidden="true" />
          {t.city}
        </p>
        {backendEnabled ? (
          <Suspense fallback={<p>{t.otherCity}</p>}>
            <CityInterest />
          </Suspense>
        ) : (
          <p>{t.otherCity}</p>
        )}
      </div>
    </div>
  );
};

export default HomeSimples;
