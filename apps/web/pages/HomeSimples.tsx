import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronRight, LayoutGrid, MapPin, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { SearchExits, useLexicalEngine, type LexicalSearchState } from '../catalog/useLexicalEngine';
import RideShortcut from '../components/catalog/RideShortcut';
import SearchOffline from '../components/catalog/SearchOffline';
import SearchStatus from '../components/catalog/SearchStatus';
import WorkShortcut from '../components/catalog/WorkShortcut';
import Button from '../components/ui/Button';
import Skeleton from '../components/ui/Skeleton';
import { simpleButton, simpleInput } from '../components/ui/classes';
import { loadPublicSettings } from '../config/features';
import { LAUNCH_CELL, openServices } from '../config/launchCell';
import { useAuth } from '../contexts/AuthContext';
import { home as t } from '../copy/cliente/home';
import { lazyPiece } from '../lib/lazyPiece';
import { phraseState, requestPath, useTypedPhrase } from '../lib/requestEntry';
import { useAsync } from '../lib/useAsync';
import { backendEnabled } from '../lib/supabase';
import { useRideNetwork } from '../lib/useRideNetwork';
import { useRidesShown } from '../lib/useRidesShown';
import { listMyBookings } from '../services/bookings';
import { listAnswers, listMyRequestSummaries } from '../services/requests';
import { buildServiceList, countAnswers, type ServiceItem } from './cliente/meusServicosList';
import { ongoingItem, serviceName, shortcutsOf } from './homeSimplesModel';

// The simple Home of plan SC-03 (ui_journeys.cliente): one question, at most 6 shortcuts of the launch cell,
// the way to the rides while there are drivers, and the work door. Whoever has something going on sees it first. The page never asks the
// device for its position; the city line says what the catalogue covers.
//
// Nothing here imports the catalogue (120 kB, seconds on a weak network): it comes with the search, after the
// question is on the screen (DD237).

const SUGGESTIONS = 4;

// Plan SC-07: the city question loads on demand; until then the line says what is served.
const CityInterest = lazyPiece(() => import('../components/cliente/CityInterest'), <p>{t.otherCity}</p>);

/** Once the screen is drawn and the device is free. Safari has no requestIdleCallback. */
const whenIdle = (work: () => void): (() => void) => {
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = window.setTimeout(work, 200);
    return () => window.clearTimeout(timer);
  }
  const idle = window.requestIdleCallback(work, { timeout: 2000 });
  return () => window.cancelIdleCallback(idle);
};

const actionFor = (item: ServiceItem): string => {
  if (item.next) return t.ongoingAction[item.next];
  // A request that waits for the person has an answer to read
  return item.kind === 'pedido' && item.group === 'voce' ? t.ongoingAction.resposta : t.ongoingAction[item.kind];
};

const Ongoing: React.FC<{ userId: string; lexical: LexicalSearchState }> = ({ userId, lexical }) => {
  const list = useAsync(async () => {
    const [requests, bookings] = await Promise.all([listMyRequestSummaries(userId), listMyBookings(userId)]);
    // Without the answers the card still shows the request, only not that somebody replied
    const answers = await listAnswers(requests.map(request => request.id)).catch(() => undefined);
    return buildServiceList(requests, bookings, answers && countAnswers(requests, answers, Date.now()));
  }, `home-ongoing:${userId}`);
  const item = ongoingItem(list.data ?? []);
  if (!item) return null;
  const name = serviceName(item.occupationSlug, lexical);
  return (
    <section aria-labelledby="home-ongoing" className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-3">
      <h2 id="home-ongoing" className="text-lg font-bold text-gray-800">
        {t.ongoingTitle}
      </h2>
      <p className="text-base text-gray-700">
        {t.ongoingKinds[item.kind]}{name && `: ${name}`}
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

interface QuestionProps {
  lexical: LexicalSearchState;
  query: string;
  onType: (query: string) => void;
  asksRide: boolean;
  asksWork: boolean;
}

const QuestionSearch: React.FC<QuestionProps> = ({ lexical, query, onType, asksRide, asksWork }) => {
  const navigate = useNavigate();
  const { engine, prime, waiting, failed } = lexical;
  const field = useRef<HTMLInputElement>(null);
  const [missing, setMissing] = useState(false);
  const [listOpen, setListOpen] = useState(query !== '');
  const [active, setActive] = useState(-1);
  const typed = query.trim().length >= 2;
  const suggestions = useMemo(() => (typed && engine ? engine.services(query).slice(0, SUGGESTIONS) : []), [typed, query, engine]);
  // "preciso de uma" is half a phrase, not a search with no result
  const empty = suggestions.length === 0 && (engine?.saysWhat(query) ?? false);
  const expanded = listOpen && suggestions.length > 0;
  const activeOption = expanded ? suggestions[active] : undefined;
  const state = phraseState(query);
  /** Left in the history of this screen: "Voltar" on the next one finds here what was typed. */
  const keepTyped = () => navigate('.', { replace: true, state });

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
      keepTyped();
      navigate(requestPath(activeOption.slug), { state });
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
          if (typed) {
            keepTyped();
            // The words go with the navigation, never in the address (lib/requestEntry.ts)
            navigate('/search', { state });
            return;
          }
          setMissing(true);
          field.current?.focus();
        }}
      >
        <h1 className="mb-3 text-2xl font-bold text-gray-800">
          <label htmlFor="home-pergunta">{t.question}</label>
        </h1>
        <div className="relative">
          <input
            ref={field}
            id="home-pergunta"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls="home-sugestoes"
            aria-activedescendant={activeOption ? `home-sugestao-${activeOption.slug}` : undefined}
            aria-invalid={missing || undefined}
            aria-describedby={missing ? 'home-pergunta-falta' : undefined}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t.placeholder}
            className={`${simpleInput} pl-11`}
            value={query}
            onFocus={prime}
            onChange={e => {
              onType(e.target.value);
              setMissing(false);
              setListOpen(true);
              setActive(-1);
            }}
            onKeyDown={onKeyDown}
          />
          <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
        </div>
        {missing && (
          <p id="home-pergunta-falta" role="alert" className="mt-2 text-base font-semibold text-red-700">
            {t.missing}
          </p>
        )}
        <Button type="submit" variant="simple" className="mt-3">
          {t.search}
        </Button>
      </form>
      {typed && !empty && !failed && <SearchStatus waiting={waiting} services={suggestions} />}
      {typed && failed && (
        <SearchOffline
          waiting={waiting}
          onRetry={() => {
            keepTyped();
            prime();
          }}
        />
      )}
      {typed && (
        <Suspense fallback={null}>
          <SearchExits query={query} ride={asksRide} work={asksWork} empty={empty} />
        </Suspense>
      )}
      {expanded && (
        <ul
          id="home-sugestoes"
          role="listbox"
          aria-label={t.suggestions}
          className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg"
        >
          {suggestions.map(({ slug, name }, index) => (
            <li key={slug} role="presentation">
              <Link
                id={`home-sugestao-${slug}`}
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                to={requestPath(slug)}
                state={state}
                onClick={keepTyped}
                className={`flex min-h-12 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 text-base font-medium text-gray-800 last:border-b-0 hover:bg-gray-50 ${index === active ? 'bg-gray-100' : ''}`}
              >
                {name}
                <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-gray-500" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const HomeSimples: React.FC = () => {
  const auth = useAuth();
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const rides = useRideNetwork();
  const { shown: ridesShown } = useRidesShown();
  const lexical = useLexicalEngine('cliente');
  const { engine, prime } = lexical;
  const typedBefore = useTypedPhrase();
  const [query, setQuery] = useState(typedBefore);
  const asksRide = ridesShown && (engine?.isRide(query) ?? false);
  const asksWork = engine?.isWork(query) ?? false;
  useEffect(() => whenIdle(prime), [prime]);
  const shortcuts = shortcutsOf(settings.data?.featuredOccupations ?? [], lexical);
  // The owner saved the districts of the launch: these services are open, and the others are still to come
  const pilot = settings.data?.pilotNeighborhoods ?? [];
  const cell = openServices(pilot, settings.data?.featuredOccupations ?? []) !== null;
  const wholeCell = pilot.length === LAUNCH_CELL.districts.length && LAUNCH_CELL.districts.every(slug => pilot.includes(slug));
  const userId = auth.mode === 'backend' && auth.session ? auth.authUser?.id : undefined;

  return (
    <div className="mx-auto w-full max-w-xl space-y-6 px-4 py-6">
      {userId && <Ongoing userId={userId} lexical={lexical} />}
      <QuestionSearch lexical={lexical} query={query} onType={setQuery} asksRide={asksRide} asksWork={asksWork} />

      {shortcuts.length > 0 && (
        <section aria-labelledby="home-atalhos" className="space-y-2">
          <h2 id="home-atalhos" className="text-lg font-semibold text-gray-800">
            {cell ? t.cellTitle : t.shortcutsTitle}
          </h2>
          {cell && <p className="text-base text-gray-600">{wholeCell ? t.cellPlace : t.cellSomePlace}</p>}
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
            {shortcuts.map(({ slug, name }) => (
              <li key={slug}>
                {name ? (
                  <Link
                    to={requestPath(slug)}
                    className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-base font-semibold text-gray-800 hover:border-primary"
                  >
                    {name}
                    <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-gray-500" />
                  </Link>
                ) : (
                  <Skeleton className="h-12 w-full" />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-3">
        {/* Only while there are drivers. And neither one twice on the screen: a phrase that asks for it has its own answer */}
        {rides.open && !asksRide && <RideShortcut />}
        {!asksWork && <WorkShortcut />}
      </div>

      <div>
        <Link to="/categorias" className="flex min-h-12 items-center gap-2 text-base font-semibold text-primary">
          <LayoutGrid size={20} aria-hidden="true" />
          {cell ? t.soon : t.all}
        </Link>
        {cell && <p className="text-base text-gray-600">{t.soonHelp}</p>}
      </div>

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
