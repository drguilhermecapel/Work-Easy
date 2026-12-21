import React, { useMemo, useState } from 'react';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import type { Coverage } from '../../services/providers';
import type { NeighborhoodRow } from '../../services/types';
import { normalize } from '../../utils/search';
import FieldError from '../FieldError';
import Chips from '../ui/Chips';
import { simpleInput, simpleLabel } from '../ui/classes';

const SHOWN = 6;
const COVERAGES = Object.keys(t.alcances) as Coverage[];

/** Home district by name and how far the person goes (plan QT-02); "Minha zona" comes marked. */
const WhereYouWorkField: React.FC<{
  id: string;
  districts: readonly NeighborhoodRow[] | undefined;
  /** The list did not load: the screen shows the error and the way to try again. */
  failed: boolean;
  /** Districts shown before typing: the launch cell. */
  first: readonly string[];
  value: string;
  coverage: Coverage;
  error?: string;
  onChange: (neighborhoodId: string) => void;
  onCoverage: (coverage: Coverage) => void;
}> = ({ id, districts, failed, first, value, coverage, error, onChange, onCoverage }) => {
  const [query, setQuery] = useState('');
  const chosen = districts?.find(n => n.id === value);
  const shown = useMemo(() => {
    const needle = normalize(query.trim());
    const all = districts ?? [];
    const found = needle
      ? all.filter(n => normalize(n.name).includes(needle)).sort((a, b) => Number(normalize(b.name).startsWith(needle)) - Number(normalize(a.name).startsWith(needle)))
      : all.filter(n => first.includes(n.slug));
    const visible = found.slice(0, SHOWN);
    // The chosen one keeps its place, or the arrow keys would never get past the second option
    return chosen && !visible.includes(chosen) ? [chosen, ...visible.slice(0, SHOWN - 1)] : visible;
  }, [districts, query, first, chosen]);
  const nothing = normalize(query.trim()) !== '' && !!districts && !districts.some(n => normalize(n.name).includes(normalize(query.trim())));
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className={simpleLabel}>{t.onde}</label>
        <input
          id={id}
          type="text"
          autoComplete="off"
          className={simpleInput}
          placeholder={t.ondeExemplo}
          value={query}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-erro` : undefined}
          onChange={e => setQuery(e.target.value)}
        />
        {error && <FieldError id={`${id}-erro`}>{error}</FieldError>}
      </div>
      {!districts && !failed && <p role="status" className="text-base text-gray-600">{t.carregandoBairros}</p>}
      {nothing && <p role="status" className="text-base text-gray-700">{t.semBairro}</p>}
      {shown.length > 0 && (
        <Chips legend={t.ondeLegenda} options={shown.map(n => ({ value: n.id, label: n.name }))} value={chosen?.id ?? null} onChange={onChange} />
      )}
      {chosen && (
        <Chips
          legend={t.alcance}
          options={COVERAGES.map(c => ({ value: c, label: t.alcances[c] }))}
          value={coverage}
          onChange={c => onCoverage(c as Coverage)}
        />
      )}
    </div>
  );
};

export default WhereYouWorkField;
