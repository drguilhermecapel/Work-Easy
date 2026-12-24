import React, { useMemo, useState } from 'react';
import { findOccupation } from '../../catalog';
import { searchCatalog } from '../../catalog/search';
import type { Occupation } from '../../catalog/types';
import { useLexicalEngine } from '../../catalog/useLexicalEngine';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { workPhrase } from '../../pages/pro/cadastroRapidoModel';
import OccupationPicker from '../catalog/OccupationPicker';
import FieldError from '../FieldError';
import Chips from '../ui/Chips';
import LinkButton from '../ui/LinkButton';
import { simpleInput, simpleLabel } from '../ui/classes';

const SUGGESTIONS = 3;

/** "O que você faz?" in the person's words (plan QT-02): up to 3 guesses, the launch occupations, and the full list. */
const WhatYouDoField: React.FC<{
  id: string;
  phrase: string;
  value: string;
  shortcuts: readonly string[];
  error?: string;
  onChange: (phrase: string, slug: string) => void;
}> = ({ id, phrase, value, shortcuts, error, onChange }) => {
  const [listOpen, setListOpen] = useState(false);
  const lexical = useLexicalEngine('trabalho');
  const typed = workPhrase(phrase).trim().length >= 2;
  const matches = useMemo(
    () => searchCatalog(workPhrase(phrase), SUGGESTIONS, lexical.engine).flatMap(match => match.items).slice(0, SUGGESTIONS),
    [phrase, lexical.engine],
  );
  const chosen = findOccupation(value);
  const guesses = typed ? matches : shortcuts.map(slug => findOccupation(slug)).filter((o): o is Occupation => !!o);
  const options = chosen && !guesses.some(o => o.slug === chosen.slug) ? [chosen, ...guesses] : guesses;
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className={simpleLabel}>{t.oQue}</label>
        <input
          id={id}
          type="text"
          autoComplete="off"
          className={simpleInput}
          placeholder={t.oQueExemplo}
          value={phrase}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-erro` : undefined}
          onFocus={lexical.prime}
          onChange={e => onChange(e.target.value, '')}
        />
        {error && <FieldError id={`${id}-erro`}>{error}</FieldError>}
      </div>
      {options.length > 0 && (
        <Chips
          legend={typed ? t.oQueLegenda : t.oQueAtalhos}
          options={options.map(o => ({ value: o.slug, label: o.name }))}
          value={chosen?.slug ?? null}
          onChange={slug => onChange(phrase, slug)}
        />
      )}
      {typed && matches.length === 0 && !chosen && !lexical.loading && <p role="status" className="text-base text-gray-700">{t.semResultado}</p>}
      {chosen && <p role="status" className="text-base font-medium text-gray-800">{t.entendi(chosen.name)}</p>}
      <LinkButton onClick={() => setListOpen(!listOpen)} aria-expanded={listOpen} aria-controls={`${id}-lista`} className="text-base">
        {t.outraCoisa}
      </LinkButton>
      {listOpen && (
        <div id={`${id}-lista`}>
          <OccupationPicker
            id={`${id}-completa`}
            audience="profissional"
            label={t.outraCoisaRotulo}
            selected={value}
            onSelect={item => {
              onChange('', item.slug);
              setListOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
};

export default WhatYouDoField;
