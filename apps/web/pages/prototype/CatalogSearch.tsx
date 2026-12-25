import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { findArea } from '../../catalog';
import { searchCatalog, searchServices } from '../../catalog/search';
import { useLexicalEngine } from '../../catalog/useLexicalEngine';
import CatalogResults from '../../components/catalog/CatalogResults';
import ServiceAnswers from '../../components/catalog/ServiceAnswers';
import { phraseState, useTypedPhrase } from '../../lib/requestEntry';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';

const LIMIT = 30;

const SearchBox: React.FC<{ initial: string; onSearch: (query: string) => void; onFocus: () => void }> = ({ initial, onSearch, onFocus }) => {
  const [value, setValue] = useState(initial);
  return (
    <form
      role="search"
      onSubmit={event => {
        event.preventDefault();
        onSearch(value.trim());
      }}
      className="flex gap-2 max-w-xl mb-6 max-sm:flex-col"
    >
      <label htmlFor="busca-servico" className="sr-only">
        Procure um serviço ou profissão
      </label>
      <div className="relative flex-1 min-w-0">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          id="busca-servico"
          type="search"
          value={value}
          onChange={event => setValue(event.target.value)}
          onFocus={onFocus}
          placeholder="O que você precisa?"
          className="w-full min-w-0 pl-11 pr-4 py-3 bg-white border border-field rounded-xl outline-hidden focus:border-primary"
        />
      </div>
      <button type="submit" className="min-h-12 shrink-0 bg-primary text-white font-semibold px-5 rounded-xl hover:bg-primary-strong">
        Buscar
      </button>
    </form>
  );
};

/** The old journey (?ui=antiga): names and synonyms, in groups that open the page about each service. */
const GroupedResults: React.FC<{ query: string }> = ({ query }) => {
  const results = useMemo(() => searchCatalog(query, LIMIT), [query]);
  if (results.length === 0) {
    return (
      <div role="status" className="text-gray-600 space-y-2">
        <p>Nenhum serviço encontrado para "{query}". Tente outra palavra.</p>
        <p>
          Veja <Link to="/categorias" className="text-primary font-medium hover:underline">todas as categorias</Link> ou{' '}
          <Link to="/pedido" className="text-primary font-medium hover:underline">descreva o que você precisa</Link>.
        </p>
      </div>
    );
  }
  return (
    <>
      <p role="status" className="text-sm text-gray-500 mb-4">
        {results.length === LIMIT
          ? `Mostrando os ${LIMIT} resultados mais próximos.`
          : `${results.length} ${results.length === 1 ? 'resultado encontrado' : 'resultados encontrados'}.`}
      </p>
      <CatalogResults key={query} matches={results} />
    </>
  );
};

/**
 * /search with a backend: the services and professions of the catalog that match the words typed. On the simple client
 * journey the phrase is understood and each service opens its request; on the old one, names and synonyms are searched
 * and each result opens the page about the service.
 */
const CatalogSearch: React.FC = () => {
  useDocumentTitle(pageTitle('Buscar serviço'));
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // What the person types comes with the navigation, never in the address (lib/requestEntry.ts); a link from outside may bring ?q=
  const typed = useTypedPhrase();
  const query = (params.get('q') ?? typed).trim();
  const category = params.get('category');
  const lexical = useLexicalEngine('cliente');
  const { engine, prime, waiting } = lexical;
  const services = useMemo(() => (waiting ? [] : searchServices(query, engine)), [query, engine, waiting]);
  const ready = query.length >= 2;
  // A query that arrives with the screen (the Home sends one) is a first use of the search too
  useEffect(() => {
    if (ready) prime();
  }, [ready, prime]);

  // A new search on this screen changes its title: the focus goes there, and the keyboard of the phone closes
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(query);
  useEffect(() => {
    if (shown.current === query) return;
    shown.current = query;
    title.current?.focus();
  }, [query]);

  // The prototype filtered fictitious professionals by area; the area page lists its services
  if (category && findArea(category)) return <Navigate to={`/categorias/${encodeURIComponent(category)}`} replace />;

  return (
    <div className={`${lexical.on ? 'max-w-xl' : 'max-w-4xl'} mx-auto px-4 py-8 min-h-screen`}>
      <h1 ref={title} tabIndex={-1} className="text-2xl md:text-3xl font-bold text-gray-800 mb-4 outline-hidden">
        {ready ? `Resultados para "${query}"` : 'Buscar serviço'}
      </h1>

      <SearchBox key={query} initial={query} onSearch={next => navigate('/search', { state: phraseState(next) })} onFocus={prime} />

      {!ready ? (
        <p className="text-gray-600">
          Digite pelo menos duas letras para buscar. Ou veja <Link to="/categorias" className="inline-flex min-h-11 items-center text-primary font-medium hover:underline">todos os serviços</Link>.
        </p>
      ) : lexical.on ? (
        <ServiceAnswers query={query} services={services} lexical={lexical} />
      ) : (
        <GroupedResults query={query} />
      )}
    </div>
  );
};

export default CatalogSearch;
