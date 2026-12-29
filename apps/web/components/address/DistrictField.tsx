import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { bairro as t } from '../../copy/comum/bairro';
import { districtLabel, namedDistrict, searchDistricts, type DistrictLike } from '../../lib/districtSearch';
import FieldError from '../FieldError';
import BottomSheet from '../ui/BottomSheet';
import LinkButton from '../ui/LinkButton';
import OptionButton from '../ui/OptionButton';
import { simpleInput, simpleLabel } from '../ui/classes';

/**
 * "Qual é o bairro?" for who knows it by its popular name: type it and tap it. A name typed whole is chosen by
 * itself, a wrong letter still finds it, and the full list is one tap away. The value is always the official
 * district (lib/districtSearch.ts); `known` keeps the name the person used, for the screens to show back.
 */
const DistrictField = <T extends DistrictLike & { id: string }>({
  id, label, hideLabel = false, optional = false, districts, failed = false, value, chosenName, known, last, lastKnown, error, messageId, initialText, onChange, onPick, onText,
}: {
  id: string;
  /** The question. With `hideLabel` the screen already shows it as its title and this only names the field. */
  label: string;
  hideLabel?: boolean;
  /** The form can go without it: Enter here never sends the form. */
  optional?: boolean;
  /** Undefined while the list loads; the screen shows the failure and the way to try again. */
  districts: readonly T[] | undefined;
  /** The list did not come: the field stops saying that it is loading. */
  failed?: boolean;
  /** Id of the chosen district; '' while there is none. */
  value: string;
  /** Its official name, for a screen that kept the answer and has no list yet. */
  chosenName?: string;
  known?: string;
  /** Id used last time, offered before typing, and the popular name used for it. */
  last?: string;
  lastKnown?: string;
  error?: string;
  /** Id of a line of the screen that says what is missing here, in place of `error`. */
  messageId?: string;
  /** What was typed before the screen was drawn again, kept by the screen with `onText`. */
  initialText?: string;
  onChange: (id: string, known?: string) => void;
  /** A tap on an option (never typing): the screen may go on by itself. */
  onPick?: (id: string) => void;
  onText?: (text: string) => void;
}) => {
  // null = the field shows the chosen name; a text = the person is answering again
  const [text, setText] = useState<string | null>(value ? null : initialText || null);
  const [listOpen, setListOpen] = useState(false);
  const chosen = districts?.find(item => item.id === value);
  const official = chosen?.name ?? (districts || !value ? undefined : chosenName);
  const chosenLabel = official ? districtLabel(official, known) : '';
  const hits = useMemo(() => (text && districts ? searchDistricts(text, districts) : []), [text, districts]);
  const nothing = !!districts && !!text && text.trim().length > 2 && hits.length === 0;
  const recent = !text && !chosen ? districts?.find(item => item.id === last) : undefined;
  // With options on the screen the answer is one of them, and a name nobody knows is answered by the list
  const fieldMessage = error ? `${id}-erro` : hits.length === 0 && !nothing ? messageId : undefined;

  const write = (next: string | null) => {
    setText(next);
    onText?.(next ?? '');
  };

  const pick = (district: T, name?: string) => {
    onChange(district.id, name);
    write(null);
    setListOpen(false);
    onPick?.(district.id);
  };

  const tap = (district: T, name?: string) => {
    // The option goes away with the tap: a screen reader stays on what was chosen, and no keyboard opens
    document.getElementById(`${id}-dito`)?.focus({ preventScroll: true });
    pick(district, name);
  };

  const type = (typed: string) => {
    write(typed);
    const named = districts ? namedDistrict(typed, districts) : null;
    if (named) onChange(named.district.id, named.known);
    else if (value) onChange('');
  };

  const option = (district: T, name: string | undefined, note?: string) => (
    <li key={district.id}>
      <OptionButton
        selected={district.id === value}
        icon={<MapPin size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}
        note={note}
        onClick={() => tap(district, name)}
      >
        {districtLabel(district.name, name)}
      </OptionButton>
    </li>
  );

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className={hideLabel ? 'sr-only' : simpleLabel}>
          {label}
        </label>
        <input
          id={id}
          type="text"
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          spellCheck={false}
          className={simpleInput}
          placeholder={t.exemplo}
          value={text ?? chosenLabel}
          aria-invalid={fieldMessage ? true : undefined}
          aria-describedby={fieldMessage}
          onFocus={event => event.currentTarget.select()}
          onChange={event => type(event.target.value)}
          onKeyDown={event => {
            // Enter on the only answer takes it, instead of sending an unanswered form
            if (event.key !== 'Enter') return;
            const only = text !== null && hits.length === 1;
            if (only || optional) event.preventDefault();
            if (only) pick(hits[0].district, hits[0].known);
          }}
        />
        {error && <FieldError id={`${id}-erro`}>{error}</FieldError>}
      </div>
      {!districts && !failed && text !== null && <p role="status" className="text-base text-gray-600">{t.carregando}</p>}
      {(hits.length > 0 || recent) && (
        <ul aria-label={t.toque} aria-describedby={hits.length > 0 ? messageId : undefined} className="space-y-2">
          {hits.map(hit => option(hit.district, hit.known))}
          {recent && option(recent, lastKnown, t.usado)}
        </ul>
      )}
      <p id={`${id}-dito`} role="status" tabIndex={-1} className={nothing ? 'text-base text-gray-700' : 'sr-only'}>
        {nothing ? t.naoAchamos : chosenLabel ? t.escolhido(chosenLabel) : ''}
      </p>
      {districts && (nothing || !text) && (
        <LinkButton className="text-base" aria-describedby={nothing ? messageId : undefined} onClick={() => setListOpen(true)}>
          {t.lista}
        </LinkButton>
      )}
      <BottomSheet open={listOpen} title={t.listaTitulo} onClose={() => setListOpen(false)}>
        <ul className="space-y-2">{districts?.map(district => option(district, undefined))}</ul>
      </BottomSheet>
    </div>
  );
};

export default DistrictField;
