import { Suspense, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { CATEGORIES, findOccupation } from '../../catalog';
import { groupFamilies } from '../../catalog/groups.mjs';
import { searchCatalog } from '../../catalog/search';
import type { Occupation } from '../../catalog/types';
import { inputClass, labelClass } from '../ui/classes';
import { SearchExits, useLexicalEngine } from '../../catalog/useLexicalEngine';
import { useRidesShown } from '../../lib/useRidesShown';
import CatalogResults from './CatalogResults';


interface Props {
  id: string;
  label: string;
  selected?: string;
  errorId?: string;
  onSelect: (item: Occupation) => void;
  /**
   * Who is choosing. A client (default) gets the new search of the client journey with its exits and the ride
   * shortcut; a professional choosing what they do gets the new search of the work journey and no client exits.
   */
  audience?: 'cliente' | 'profissional';
  /** "Conte com suas palavras" on a screen that already is the request: the screen keeps the text itself. */
  onDescribe?: (text: string) => void;
}

/** The browse and text paths both return a concrete occupation, never a family. */
export default function OccupationPicker({ id, label, selected, errorId, onSelect, audience = 'cliente', onDescribe }: Props) {
  const [query, setQuery] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [areaSlug, setAreaSlug] = useState('');
  const category = CATEGORIES.find(c => c.slug === categorySlug);
  const area = category?.areas.find(a => a.slug === areaSlug);
  const client = audience === 'cliente';
  const lexical = useLexicalEngine(client ? 'cliente' : 'trabalho');
  const { engine } = lexical;
  const matches = useMemo(() => searchCatalog(query, 8, engine), [query, engine]);
  const { shown } = useRidesShown();
  const ride = shown && (engine?.isRide(query) ?? false);
  const exits = client && lexical.on;
  const chosen = findOccupation(selected);
  const choose = (item: Occupation) => {
    onSelect(item);
    setQuery('');
    setCategorySlug('');
    setAreaSlug('');
  };
  return (
    <div className="space-y-2">
      {chosen && (
        <p className="text-sm text-gray-800 bg-primary/5 border border-primary/20 rounded-lg p-3" role="status">
          Serviço escolhido: <strong>{chosen.name}</strong> · {chosen.family}
        </p>
      )}
      <label className={labelClass} htmlFor={id}>{label}</label>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
        <input
          id={id}
          type="search"
          className={inputClass + ' pl-9'}
          placeholder="Ex.: faxina, encanador, aula de inglês"
          autoComplete="off"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onFocus={lexical.prime}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
        />
      </div>
      {query.trim().length >= 2 && exits && (
        <Suspense fallback={null}>
          <SearchExits query={query} ride={ride} empty={matches.length === 0 && !lexical.loading}
            onDescribe={onDescribe && (text => { onDescribe(text); setQuery(''); })} />
        </Suspense>
      )}
      {query.trim().length >= 2 ? (
        matches.length > 0 ? <CatalogResults key={query} matches={matches} selected={selected} onSelect={choose} /> :
          exits ? null :
          <p role="status" className="text-sm text-gray-600">Nenhum serviço encontrado. Tente outra palavra ou apague a busca para explorar as categorias.</p>
      ) : (
        <details key={selected} className="space-y-2">
          <summary className="cursor-pointer min-h-11 py-3 text-sm font-semibold text-secondary">Escolher por categoria</summary>
          <label className={labelClass} htmlFor={id + '-categoria'}>Categoria</label>
          <select id={id + '-categoria'} className={inputClass} value={categorySlug}
            onChange={event => { setCategorySlug(event.target.value); setAreaSlug(''); }}>
            <option value="">Escolha a categoria</option>
            {CATEGORIES.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
          {category && (
            <>
              <label className={labelClass} htmlFor={id + '-area'}>Área</label>
              <select id={id + '-area'} className={inputClass} value={areaSlug} onChange={event => setAreaSlug(event.target.value)}>
                <option value="">Escolha a área</option>
                {category.areas.map(a => <option key={a.slug} value={a.slug}>{a.name}</option>)}
              </select>
            </>
          )}
          {area && (
            <CatalogResults
              key={area.slug}
              matches={groupFamilies(area.occupations).map(group => ({ ...group, direct: false }))}
              selected={selected}
              onSelect={choose}
            />
          )}
        </details>
      )}
    </div>
  );
}
