import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Search, MapPin, CarFront, ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { CATEGORIES, findArea } from '../catalog';
import Button from '../components/ui/Button';
import Field from '../components/ui/Field';
import { inputClass } from '../components/ui/classes';
import { useAuth } from '../contexts/AuthContext';
import { RIDE_DESTINATION_MAX, rideEntryPath } from '../lib/rideEntry';
import { searchCatalog, suggestionHref } from '../catalog/search';
import { useAsync } from '../lib/useAsync';
import Loading from '../components/ui/Loading';
import { useJourney } from '../lib/useJourney';

// Plan SC-03: with ui_journeys.cliente on for this device, the Home is one question (pages/HomeSimples.tsx).
const HomeSimples = lazy(() => import('./HomeSimples'));

// Demo mode: the prototype's description of the flow. With a backend the steps
// describe what the app really does (request, proposals, agreement, review).
const DEMO_STEPS = [
  { title: 'Escolha o Profissional', text: 'Compare avaliações, preços e distância para encontrar o melhor prestador.' },
  { title: 'Solicite e Combine', text: 'Envie seu pedido. O profissional responde com uma proposta e vocês combinam os detalhes.' },
  { title: 'Avalie o Serviço', text: 'Depois do serviço, conte como foi e ajude outras pessoas a escolher.' },
];

const BACKEND_STEPS = [
  { title: 'Conte o que você precisa', text: 'Escolha o serviço, informe o bairro e descreva o pedido.' },
  { title: 'Receba propostas', text: 'Profissionais que atendem esse serviço podem responder com preço e condições.' },
  { title: 'Combine e avalie', text: 'Você escolhe a proposta, combina os detalhes e, depois do atendimento, pode avaliar.' },
];

const HomeAntiga: React.FC = () => {
  const navigate = useNavigate();
  const { mode, session } = useAuth();
  const backend = mode === 'backend';
  // The ride form shows only when the server says that the network takes requests (DD235). Until it answers, or if it
  // does not, the page offers the way to drive: it never asks a destination for a ride that nobody would make.
  // Loaded on demand: the ride service stays out of the first bytes of the site.
  const rides = useAsync(() => (backend ? import('../services/rideInterest').then(m => m.rideNetworkOpen()) : Promise.resolve(false)), `home-rede:${backend}`).data === true;
  const [searchTerm, setSearchTerm] = useState('');
  const suggestions = useMemo(() => searchCatalog(searchTerm, 6), [searchTerm]);
  // Combobox state: the list opens while the visitor types; `active` is the option the arrow keys are on (-1: none).
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const expanded = listOpen && suggestions.length > 0;
  const activeOption = expanded ? suggestions[active] : undefined;
  const [rideDestination, setRideDestination] = useState('');
  const steps = backend ? BACKEND_STEPS : DEMO_STEPS;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/search?q=${encodeURIComponent(searchTerm.trim())}`);
  };

  const handleSearchKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (suggestions.length === 0) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      // Wraps around; from "none", ArrowDown goes to the first option and ArrowUp to the last
      const from = expanded ? active : -1;
      setActive(from < 0 && step < 0 ? suggestions.length - 1 : (from + step + suggestions.length) % suggestions.length);
      setListOpen(true);
    } else if (e.key === 'Enter' && activeOption) {
      // Same destination as a click on the suggestion; without an active option Enter submits the search
      e.preventDefault();
      navigate(suggestionHref(activeOption));
    } else if (e.key === 'Escape' && expanded) {
      e.preventDefault();
      setListOpen(false);
      setActive(-1);
    }
  };

  const handleRide = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(rideEntryPath(rideDestination));
  };

  return (
    <div className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <section className="bg-linear-to-br from-primary to-secondary text-white pb-16 pt-10 px-4 rounded-b-4xl shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none">
             <div className="absolute right-0 top-0 w-64 h-64 bg-white rounded-full mix-blend-overlay filter blur-3xl opacity-30 animate-blob"></div>
             <div className="absolute left-0 bottom-0 w-64 h-64 bg-white rounded-full mix-blend-overlay filter blur-3xl opacity-30 animate-blob" style={{ animationDelay: '2s' }}></div>
        </div>

        <div className="max-w-xl mx-auto text-center relative z-10">
          <h1 className="text-3xl md:text-5xl font-bold mb-4">
            Contrate serviços <br/> sem complicação
          </h1>
          <p className="text-purple-100 mb-8 text-lg">
            Serviços de todas as áreas e profissionais liberais. <br className="hidden md:block"/> Encontre quem sabe fazer perto de você.
          </p>

          <form onSubmit={handleSearch} className="max-w-md mx-auto">
            <label htmlFor="home-service-search" className="mb-2 block px-2 text-left text-sm font-semibold">
              O que você precisa?
            </label>
            <div className="home-search flex items-center rounded-2xl bg-white p-2 shadow-lg">
              <div className="pl-3 text-gray-400">
                <Search size={20} />
              </div>
              <input
                id="home-service-search"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={expanded}
                aria-controls="home-service-suggestions"
                aria-activedescendant={activeOption ? `home-service-suggestion-${activeOption.items[0].slug}` : undefined}
                autoComplete="off"
                placeholder="Ex.: diarista, eletricista"
                className="min-w-0 flex-1 rounded-lg bg-transparent p-3 text-gray-800 placeholder:text-gray-500"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setListOpen(true);
                  setActive(-1);
                }}
                onKeyDown={handleSearchKeys}
                onBlur={() => {
                  setListOpen(false);
                  setActive(-1);
                }}
              />
              <button type="submit" className="shrink-0 bg-secondary text-white p-3 rounded-xl font-semibold hover:bg-secondary-strong transition-colors">
                Buscar
              </button>
            </div>
          </form>

          {expanded && (
            <ul
              id="home-service-suggestions"
              role="listbox"
              aria-label="Sugestões"
              className="max-w-md mx-auto mt-2 bg-white rounded-2xl shadow-lg text-left overflow-hidden"
              // The focus stays in the field while a suggestion is clicked, so the list is still there for the click
              onMouseDown={(e) => e.preventDefault()}
            >
              {suggestions.map((group, index) => {
                const o = group.items[0];
                return (
                  <li key={o.slug} role="presentation">
                    <Link
                      id={`home-service-suggestion-${o.slug}`}
                      role="option"
                      aria-selected={index === active}
                      tabIndex={-1}
                      to={suggestionHref(group)}
                      className={`flex items-baseline justify-between gap-3 px-4 py-2.5 hover:bg-gray-50 border-b border-gray-100 last:border-b-0 ${index === active ? 'bg-gray-100' : ''}`}
                    >
                      <span className="text-gray-800 font-medium">{group.direct ? o.name : group.name}</span>
                      <span className="text-xs text-gray-500 text-right">{group.direct ? findArea(o.areaSlug)?.name : `${group.items.length} opções`}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Ride entry: the text is only a destination search for /corridas, nothing is promised here.
              The rehearsal of the demo mode has a fixed catalogue and no use for the text, so it gets a plain link.
              That link has no white tint under its label: over the lighter end of the gradient the tint took
              white text below 4.5:1. */}
          {!backend ? (
            <Link to="/corridas" className="mx-auto mt-6 flex min-h-12 max-w-md items-center justify-between gap-3 rounded-xl border border-white/60 px-4 py-3 text-left font-semibold text-white transition-colors hover:bg-black/10">
              <span className="flex items-center gap-3"><CarFront size={20} aria-hidden="true" /> Planejar uma corrida</span>
              <ArrowRight size={18} aria-hidden="true" className="shrink-0" />
            </Link>
          ) : !rides ? (
            <Link to={session ? '/motorista' : '/entrar?next=%2Fmotorista'} className="mx-auto mt-6 flex min-h-12 max-w-md items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left text-gray-900 shadow-lg transition-colors hover:bg-gray-50">
              <span className="flex items-center gap-3">
                <CarFront size={24} aria-hidden="true" className="shrink-0 text-primary" />
                <span>
                  <span className="block font-semibold">Quero dirigir</span>
                  <span className="block text-base text-gray-600">Levar passageiros de carro pela WorkEasy</span>
                </span>
              </span>
              <ArrowRight size={18} aria-hidden="true" className="shrink-0" />
            </Link>
          ) : (
          <form onSubmit={handleRide} // The hero is white text: the form sets its own colour, or what is typed is white on white.
            className="mx-auto mt-6 max-w-md rounded-2xl bg-white p-3 text-left text-gray-900 shadow-lg">
            <Field id="home-ride-destination" label="Para onde?">
              <input
                id="home-ride-destination"
                type="text"
                maxLength={RIDE_DESTINATION_MAX}
                autoComplete="off"
                placeholder="Endereço ou ponto de destino"
                className={inputClass + ' text-gray-900 placeholder:text-gray-500'}
                value={rideDestination}
                onChange={(e) => setRideDestination(e.target.value)}
              />
            </Field>
            <Button type="submit" className="mt-2 w-full">
              <CarFront size={18} aria-hidden="true" /> Ver opções de corrida
            </Button>
          </form>
          )}

          {backend && (
            <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
              <Link to="/pedido" className="bg-white text-primary font-semibold px-5 py-2.5 rounded-xl shadow-xs hover:bg-gray-50 transition-colors">
                Pedir um serviço
              </Link>
              <Link to="/para-profissionais" className="border border-white/70 text-white font-semibold px-5 py-2.5 rounded-xl hover:bg-black/10 transition-colors">
                Quero trabalhar
              </Link>
            </div>
          )}

          {/* The served area, said as what it is: the catalogue and the neighbourhoods are those of one city.
              It is not the visitor's position, and this page never asks the device for one. */}
          <p className="flex items-center justify-center mt-4 text-white text-sm">
            <MapPin size={14} className="mr-1" aria-hidden="true" />
            Serviços na cidade de São Paulo
          </p>
        </div>
      </section>

      {/* Categories Section */}
      <section className="max-w-7xl mx-auto px-4 py-12 w-full">
        <div className="flex justify-between items-end mb-8">
          <h2 className="text-xl md:text-2xl font-bold text-gray-800">Categorias</h2>
          <Link to="/categorias" className="text-primary text-sm font-bold hover:bg-primary/5 px-3 py-1 rounded-full transition-colors">
            Ver todas
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-4 gap-y-8">
          {CATEGORIES.map(category => {
            const Icon = category.areas[0].icon;
            return (
              <Link
                key={category.slug}
                to={`/categorias?categoria=${category.slug}`}
                className="flex flex-col items-center gap-3 group"
              >
                <span className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-2xl shadow-xs border border-gray-100 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white group-hover:shadow-lg group-hover:shadow-primary/30 transition-all duration-300 ease-out transform group-hover:-translate-y-1">
                  <Icon aria-hidden="true" strokeWidth={1.5} className="w-8 h-8 sm:w-10 sm:h-10 transition-transform duration-300 group-hover:scale-110" />
                </span>
                <span className="text-sm font-medium text-gray-600 group-hover:text-primary transition-colors text-center leading-tight w-full px-1">
                  {category.name}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Value Props / How it works */}
      <section className="bg-gray-100 py-16 px-4">
        <div className="max-w-7xl mx-auto">
           <h2 className="text-2xl font-bold text-gray-800 text-center mb-10">Como funciona o WorkEasy?</h2>

           <div className="grid md:grid-cols-3 gap-8">
             {steps.map((step, index) => (
               <div key={step.title} className="bg-white p-6 rounded-xl shadow-xs text-center hover:shadow-md transition-shadow duration-300">
                  <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-xl">{index + 1}</div>
                  <h3 className="font-bold text-lg mb-2">{step.title}</h3>
                  <p className="text-gray-600 text-sm">{step.text}</p>
               </div>
             ))}
           </div>

           {backend && (
             <p className="text-center text-gray-600 mt-10">
               Presta algum serviço?{' '}
               <Link to="/para-profissionais" className="text-primary font-semibold hover:underline">Veja como trabalhar no WorkEasy</Link>.
             </p>
           )}
        </div>
      </section>
    </div>
  );
};

const Home: React.FC = () => {
  const { isNew, ready } = useJourney('cliente');
  if (!ready) return <Loading />;
  return isNew ? (
    <Suspense fallback={<Loading />}>
      <HomeSimples />
    </Suspense>
  ) : (
    <HomeAntiga />
  );
};

export default Home;
