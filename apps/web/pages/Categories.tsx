import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { CATEGORIES } from '../catalog';
import { CATEGORIES_LEAD, CATEGORIES_TITLE, categoriesMeta } from '../catalog/prose.mjs';
import { searchCatalog, searchServices } from '../catalog/search';
import { useLexicalEngine } from '../catalog/useLexicalEngine';
import CatalogResults from '../components/catalog/CatalogResults';
import ServiceAnswers from '../components/catalog/ServiceAnswers';
import { HEADING, PAGE, Paragraph, rowCard, rowItem } from '../components/seo/Prose';
import FoldRow from '../components/ui/FoldRow';
import RowLink from '../components/ui/RowLink';
import { simpleInput } from '../components/ui/classes';
import { phraseState, useTypedPhrase } from '../lib/requestEntry';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const TITLE = categoriesMeta(CATEGORIES.map(category => category.name)).title;

/** The old journey (?ui=antiga): names and synonyms, in groups that open the page about each service. */
const GroupedResults: React.FC<{ filter: string }> = ({ filter }) => {
  const matches = useMemo(() => searchCatalog(filter, 30), [filter]);
  return (
    <section aria-label="Resultados">
      <p role="status" className="sr-only">
        {matches.length === 0 ? 'Nenhum serviço encontrado.' : `${matches.length} ${matches.length === 1 ? 'resultado encontrado' : 'resultados encontrados'}.`}
      </p>
      {matches.length > 0 ? (
        <CatalogResults key={filter} matches={matches} />
      ) : (
        <Paragraph text={`Nada encontrado para "${filter}". Tente outra palavra.`} />
      )}
    </section>
  );
};

/** Every service: the same search as the Home, then the list in groups (DD237). */
const Categories: React.FC = () => {
  useDocumentTitle(TITLE);
  const [params] = useSearchParams();
  const brought = useTypedPhrase();
  // Only what was typed here: a phrase brought from the Home goes on to the request, it does not search again
  const { state, search } = useLocation();
  const here = (state as { busca?: unknown } | null)?.busca;
  const [filter, setFilter] = useState(typeof here === 'string' ? here : '');
  const navigate = useNavigate();
  /** Left in the history of this screen: "Voltar" on the next one finds here what was typed. */
  const keepTyped = (event: React.MouseEvent) => {
    if (filter && (event.target as HTMLElement).closest('a')) navigate(`.${search}`, { replace: true, state: { busca: filter, ...phraseState(brought) } });
  };
  const title = useRef<HTMLHeadingElement>(null);
  const answers = useRef<HTMLDivElement>(null);
  const lexical = useLexicalEngine('cliente');
  const { engine, prime, waiting } = lexical;
  const services = useMemo(() => (waiting ? [] : searchServices(filter, engine)), [filter, engine, waiting]);
  const filtering = filter.trim().length >= 2;
  // Words that were already in the field when the page opened are a first use of the search too
  useEffect(() => {
    if (filtering) prime();
  }, [filtering, prime]);
  const answered = filtering && (!lexical.on || services.length > 0);
  const selected = CATEGORIES.find(category => category.slug === params.get('categoria'));
  const categories = selected ? [selected, ...CATEGORIES.filter(category => category !== selected)] : CATEGORIES;

  return (
    <div className={`${PAGE} min-h-screen`}>
      <header>
        <h1 ref={title} tabIndex={-1} className={`${HEADING} outline-hidden`}>{CATEGORIES_TITLE}</h1>
        <Paragraph text={CATEGORIES_LEAD} />
      </header>
      {/* The key of the phone's keyboard that searches closes it, so that the answers are seen */}
      <form
        role="search"
        className="relative"
        onSubmit={event => {
          event.preventDefault();
          answers.current?.focus();
        }}
      >
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="search"
          value={filter}
          onFocus={prime}
          onChange={e => setFilter(e.target.value)}
          placeholder="Ex.: minha pia está vazando"
          aria-label="Procure um serviço ou profissão"
          className={`${simpleInput} pl-11`}
        />
      </form>
      {filtering && (
        <div ref={answers} tabIndex={-1} className="outline-hidden" onClickCapture={keepTyped}>
          {lexical.on ? (
            <ServiceAnswers
              query={filter}
              services={services}
              lexical={lexical}
              onAll={() => {
                setFilter('');
                title.current?.focus();
              }}
            />
          ) : (
            <GroupedResults filter={filter} />
          )}
        </div>
      )}
      {!answered && (
        <ul className="space-y-2" onClickCapture={keepTyped}>
          {categories.map(category => {
            const Icon = category.areas[0].icon;
            return (
              <li key={category.slug} className={rowCard}>
                <FoldRow title={category.name} open={category === selected} icon={<Icon aria-hidden="true" size={24} strokeWidth={1.75} className="shrink-0 text-primary" />}>
                  <ul>
                    {category.areas.map(area => (
                      <li key={area.slug} className={rowItem}>
                        <RowLink to={`/categorias/${area.slug}`} state={phraseState(filter || brought)} label={area.name} />
                      </li>
                    ))}
                  </ul>
                </FoldRow>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default Categories;
