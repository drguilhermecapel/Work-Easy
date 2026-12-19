import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, ChevronRight, ChevronDown } from 'lucide-react';
import { CATEGORIES } from '../catalog';
import { categoriesLead, categoriesMeta } from '../catalog/prose.mjs';
import { searchCatalog } from '../catalog/search';
import CatalogResults from '../components/catalog/CatalogResults';
import { Notice } from '../components/seo/Prose';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const TITLE = categoriesMeta(CATEGORIES.map(category => category.name)).title;

const Categories: React.FC = () => {
  useDocumentTitle(TITLE);
  const [params] = useSearchParams();
  const [filter, setFilter] = useState('');
  const matches = useMemo(() => searchCatalog(filter, 30), [filter]);
  const filtering = filter.trim().length >= 2;
  const selected = CATEGORIES.find(category => category.slug === params.get('categoria'));
  const categories = selected ? [selected, ...CATEGORIES.filter(category => category !== selected)] : CATEGORIES;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 min-h-screen">
      <h1 className="text-2xl md:text-3xl font-bold text-gray-800 mb-2">Todas as categorias</h1>
      <p className="text-sm text-gray-600 mb-6">{categoriesLead(CATEGORIES.length)}</p>
      <div className="relative max-w-xl mb-8">
        <Search size={18} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="search"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Procure um serviço ou profissão"
          aria-label="Procure um serviço ou profissão"
          className="w-full min-w-0 pl-11 pr-4 py-3 bg-white border border-field rounded-xl outline-hidden focus:ring-2 focus:ring-primary/40 focus:border-primary"
        />
      </div>
      <p role="status" className="sr-only">
        {filtering ? (matches.length === 0 ? 'Nenhum serviço encontrado.' : `${matches.length} ${matches.length === 1 ? 'resultado encontrado' : 'resultados encontrados'}.`) : ''}
      </p>
      {filtering ? (
        <section aria-label="Resultados">
          {matches.length === 0 ? (
            <p className="text-gray-500">Nada encontrado para "{filter}". Tente outra palavra.</p>
          ) : <CatalogResults key={filter} matches={matches} />}
        </section>
      ) : (
        <div className="grid sm:grid-cols-2 items-start gap-4">
          {categories.map(category => {
            const Icon = category.areas[0].icon;
            return (
              <details key={category.slug} open={category === selected} className="group bg-white rounded-2xl border border-gray-200 shadow-xs">
                <summary className="cursor-pointer list-none flex items-center gap-3 p-4">
                  <span className="w-11 h-11 shrink-0 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Icon aria-hidden="true" size={22} strokeWidth={1.75} />
                  </span>
                  <span className="flex-1">
                    <span className="block font-bold text-gray-800">{category.name}</span>
                    <span className="text-xs text-gray-500">{category.areas.length} áreas</span>
                  </span>
                  <ChevronDown size={18} aria-hidden="true" className="text-secondary group-open:rotate-180" />
                </summary>
                <ul>
                  {category.areas.map(area => (
                    <li key={area.slug} className="border-t border-gray-100">
                      <Link to={`/categorias/${area.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                        <span className="flex-1">
                          <span className="block font-semibold text-secondary">{area.name}</span>
                          <span className="block text-sm text-gray-600">{area.description}</span>
                        </span>
                        <ChevronRight size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}
      <div className="mt-8"><Notice /></div>
    </div>
  );
};

export default Categories;
