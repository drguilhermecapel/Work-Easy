import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BriefcaseBusiness } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { searchCatalog } from '../../catalog/search';
import type { Occupation } from '../../catalog/types';
import { useLexicalEngine } from '../../catalog/useLexicalEngine';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { namedOccupation, saysWork, workPhrase } from '../../pages/pro/cadastroRapidoModel';
import OccupationPicker from '../catalog/OccupationPicker';
import LinkButton from '../ui/LinkButton';
import OptionButton from '../ui/OptionButton';
import { simpleInput } from '../ui/classes';

const SUGGESTIONS = 3;

/**
 * "O que você faz?" in the person's words (plan QT-02): up to 3 guesses, the launch occupations before typing, and
 * the full list one tap away. A tap chooses and goes on. Words that name one occupation choose it by themselves, and
 * only show it: who is still typing is not taken to another screen.
 */
const WhatYouDoField: React.FC<{
  id: string;
  phrase: string;
  value: string;
  shortcuts: readonly string[];
  /** Id of the line of the screen that says what is missing here: it speaks of the field, of the options or of the list. */
  missingId?: string;
  /** The work chosen has not opened yet: said in place of "Entendi". */
  closed?: string;
  onChange: (phrase: string, slug: string) => void;
  /** A tap on an option (never typing): the screen may go on by itself. */
  onPick: () => void;
}> = ({ id, phrase, value, shortcuts, missingId, closed, onChange, onPick }) => {
  const lexical = useLexicalEngine('trabalho');
  const { prime } = lexical;
  const [listOpen, setListOpen] = useState(false);
  const [tapped, setTapped] = useState('');
  const wentOn = useRef(false);
  const typed = saysWork(phrase);
  const matches = useMemo(
    () => searchCatalog(workPhrase(phrase), SUGGESTIONS, lexical.engine).flatMap(match => match.items).slice(0, SUGGESTIONS),
    [phrase, lexical.engine],
  );
  const chosen = findOccupation(value);
  const named = typed ? namedOccupation(phrase, matches) : undefined;
  const guesses = named ? [named] : typed ? matches : shortcuts.map(slug => findOccupation(slug)).filter((o): o is Occupation => !!o);
  const options = chosen && !guesses.some(o => o.slug === chosen.slug) ? [chosen, ...guesses] : guesses;
  const nothing = typed && !chosen && matches.length === 0 && !lexical.loading;

  // Back on this question with words already there: the guesses must not change under the finger at the first touch
  const [openedWithWords] = useState(typed);
  useEffect(() => {
    if (openedWithWords) prime();
  }, [openedWithWords, prime]);

  // A single guess counts only after the search arrived: until then another one may still come
  const sure = named ?? (typed && matches.length === 1 && !lexical.loading ? matches[0] : undefined);
  useEffect(() => {
    if (sure && !value) onChange(phrase, sure.slug);
  }, [sure, value, phrase, onChange]);

  // Once the answer is drawn, and only once: which question comes next depends on it
  useEffect(() => {
    if (!tapped || tapped !== value || wentOn.current) return;
    wentOn.current = true;
    onPick();
  }, [tapped, value, onPick]);

  const choose = (words: string, slug: string, byTap: boolean) => {
    // A work that has not opened held the screen: the next tap may go on again
    wentOn.current = false;
    onChange(words, slug);
    setTapped(byTap ? slug : '');
  };

  return (
    <div className="space-y-3">
      {!listOpen && (
        <>
          <input
            id={id}
            type="text"
            aria-label={t.oQue}
            aria-invalid={missingId && !typed ? true : undefined}
            aria-describedby={typed ? undefined : missingId}
            autoComplete="off"
            enterKeyHint="next"
            className={simpleInput}
            placeholder={t.oQueExemplo}
            value={phrase}
            onFocus={prime}
            onChange={e => choose(e.target.value, '', false)}
          />
          {options.length > 0 && (
            <div className="space-y-2">
              <p id={`${id}-opcoes`} className="text-base text-gray-700">{typed ? t.oQueOpcoes : t.oQueAtalhos}</p>
              <ul aria-labelledby={`${id}-opcoes`} aria-describedby={typed ? missingId : undefined} className="space-y-2">
                {options.map(option => (
                  <li key={option.slug}>
                    <OptionButton
                      selected={option.slug === chosen?.slug}
                      icon={<BriefcaseBusiness size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}
                      onClick={() => choose(phrase, option.slug, true)}
                    >
                      {option.name}
                    </OptionButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p role="status" className="text-base font-medium text-gray-800">
            {nothing ? (lexical.failed ? t.semBusca : t.semResultado) : closed ? (missingId ? '' : closed) : chosen ? t.entendi(chosen.name) : ''}
          </p>
        </>
      )}
      <LinkButton
        className="text-base"
        aria-expanded={listOpen}
        aria-controls={`${id}-lista`}
        aria-describedby={typed && options.length === 0 ? missingId : undefined}
        onClick={() => setListOpen(!listOpen)}
      >
        {listOpen ? t.fecharLista : t.lista}
      </LinkButton>
      {listOpen && (
        <div id={`${id}-lista`} className="space-y-3">
          <OccupationPicker id={`${id}-completa`} audience="profissional" label={t.listaRotulo} selected={value} onSelect={item => choose('', item.slug, true)} />
          <p role="status" className="text-base font-medium text-gray-800">{missingId ? '' : closed}</p>
        </div>
      )}
    </div>
  );
};

export default WhatYouDoField;
