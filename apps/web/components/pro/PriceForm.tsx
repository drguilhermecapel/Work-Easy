import React, { useRef, useState } from 'react';
import { findOccupation } from '../../catalog';
import { PRICE_UNIT_LABELS } from '../../catalog/labels';
import type { PriceUnit } from '../../catalog/types';
import { naHora } from '../../copy/cliente/naHora';
import { falha } from '../../copy/comum/falha';
import { preco as t } from '../../copy/trabalho/preco';
import { currencySymbol } from '../../lib/money';
import { parseReaisToCents } from '../../services/proFormat';
import { closedPrice, saveService, type ServiceRow } from '../../services/proServices';
import { formatDuration } from '../cliente/format';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import { cardClassRoomy, simpleInput } from '../ui/classes';
import Field from '../ui/Field';
import LinkButton from '../ui/LinkButton';
import Select from '../ui/Select';
import { simpleScope } from '../ui/simpleScope';
import DeleteButton from './DeleteButton';
import { fieldLook } from './fieldLook';
import MoreOptions from './MoreOptions';
import { draftOf, emptyDraft, type ServiceDraft } from './serviceDraft';
import { useFormFocus } from '../ui/useFormFocus';
import { useLateNotice } from '../ui/useLateNotice';

/** The ones people use every day come first, and the first allowed one is already chosen. */
const USUAL: readonly PriceUnit[] = ['dia', 'servico', 'hora'];
const unitsOf = (allowed: readonly PriceUnit[] | undefined): PriceUnit[] => {
  // Without a known policy every unit is offered and the database has the last word (unit_not_allowed)
  const units = allowed?.length ? allowed : (Object.keys(PRICE_UNIT_LABELS) as PriceUnit[]);
  return [...USUAL.filter(unit => units.includes(unit)), ...units.filter(unit => !USUAL.includes(unit))];
};

/** Minutes to choose from; one saved before that is not here is added, so that a change of price never loses it. */
const DURATIONS = [30, 45, 50, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 1440];

interface Props {
  providerId: string;
  /** The price being changed; without it, a new one. */
  service?: ServiceRow;
  /** What the person works with, the main one first. */
  occupations: readonly string[];
  allowedUnits: Readonly<Record<string, readonly PriceUnit[] | undefined>>;
  /** Occupations that already have a price: the next one needs a name of its own. */
  priced: readonly string[];
  instantEnabled: boolean;
  onSaved: (service: ServiceRow) => void;
  onDelete?: () => Promise<void>;
  /** Absent when the form is all there is on the screen: nothing to go back to, and the title is read first. */
  onCancel?: () => void;
}

/** One number and how it is charged; what else the old form asked is under "Mais opções". */
const PriceForm: React.FC<Props> = ({ providerId, service, occupations, allowedUnits, priced, instantEnabled, onSaved, onDelete, onCancel }) => {
  const [draft, setDraft] = useState<ServiceDraft>(() => {
    if (service) return draftOf(service);
    const occupation = occupations.find(slug => !priced.includes(slug)) ?? occupations[0];
    return { ...emptyDraft(occupation), unit: unitsOf(allowedUnits[occupation])[0] };
  });
  // Null until the person writes one: the occupation is the name of the service
  const [name, setName] = useState(service?.title ?? null);
  const [attempts, setAttempts] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const late = useLateNotice();
  const root = useRef<HTMLFormElement>(null);
  // Two quick taps come before the button is drawn as disabled, and would save the price twice
  const sending = useRef(false);
  useFormFocus(root, onCancel !== undefined, attempts);

  const set = <K extends keyof ServiceDraft>(key: K, value: ServiceDraft[K]) => setDraft(current => ({ ...current, [key]: value }));
  const nameOf = (slug: string) => findOccupation(slug)?.name ?? slug;
  const needsName = !service && priced.includes(draft.occupation);
  const title = name ?? (needsName ? '' : nameOf(draft.occupation));
  const units = unitsOf(allowedUnits[draft.occupation]);
  const cents = parseReaisToCents(draft.priceMin);
  const max = draft.priceMax.trim() ? parseReaisToCents(draft.priceMax) : null;
  const durationMinutes = draft.duration ? Number(draft.duration) : null;
  const single = closedPrice({ priceMinCents: cents ?? 0, priceMaxCents: max, durationMinutes, unit: draft.unit });
  const wrong = {
    name: title.trim().length < 2 ? t.faltaNome : null,
    price: !draft.priceMin.trim() || cents === 0 ? t.falta : cents === null ? t.errado : null,
    unit: units.some(unit => unit === draft.unit) ? null : t.faltaUnidade,
    max: !draft.priceMax.trim() ? null : max === null ? t.errado : cents !== null && max < cents ? t.maximoMenor : null,
  };
  const shown = (text: string | null) => (attempts > 0 ? text : null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    if (cents === null || draft.unit === '' || Object.values(wrong).some(Boolean)) return setAttempts(count => count + 1);
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveService({
        id: draft.id, providerId, occupationSlug: draft.occupation, title, description: draft.description, priceMinCents: cents, priceMaxCents: max,
        unit: draft.unit, durationMinutes, active: draft.active, instantBooking: draft.instant,
      }));
    } catch (err) {
      setError(err);
      late.failed(falha.oQue.preco, err);
      sending.current = false;
      setBusy(false);
    }
  };

  const nameField = (
    <Field id="preco-nome" label={t.nome} hint={needsName ? t.nomeDica : undefined} error={shown(wrong.name)}>
      <input id="preco-nome" className={fieldLook(shown(wrong.name))} maxLength={120} value={title} onChange={e => setName(e.target.value)} />
    </Field>
  );
  const durations = durationMinutes && !DURATIONS.includes(durationMinutes) ? [...DURATIONS, durationMinutes].sort((a, b) => a - b) : DURATIONS;

  return (
    <form ref={root} onSubmit={event => void submit(event)} noValidate aria-label={t.titulo} className={`${cardClassRoomy} scroll-mt-20 space-y-5 ${simpleScope}`}>
      {!service && occupations.length > 1 ? (
        <Chips
          legend={t.trabalho}
          options={occupations.map(slug => ({ value: slug, label: nameOf(slug) }))}
          value={draft.occupation}
          onChange={slug => setDraft(current => ({ ...current, occupation: slug, unit: unitsOf(allowedUnits[slug])[0] }))}
        />
      ) : (
        <h2 className="text-lg font-bold text-gray-800 break-words">{service?.title ?? nameOf(draft.occupation)}</h2>
      )}
      {needsName && nameField}
      <Field id="preco-valor" label={t.campo(currencySymbol())} error={shown(wrong.price)}>
        <input id="preco-valor" className={fieldLook(shown(wrong.price))} inputMode="decimal" placeholder="180,00" value={draft.priceMin} onChange={e => set('priceMin', e.target.value)} />
      </Field>
      {units.length > 1 || draft.unit !== units[0] ? (
        <Chips
          legend={t.unidade}
          options={units.map(unit => ({ value: unit, label: PRICE_UNIT_LABELS[unit] }))}
          value={draft.unit}
          onChange={unit => set('unit', unit as PriceUnit)}
          error={shown(wrong.unit)}
        />
      ) : (
        <p className="text-base text-gray-700">{t.unidadeUnica(PRICE_UNIT_LABELS[units[0]])}</p>
      )}
      <ErrorAlert error={error} />
      <Button type="submit" variant="simple" disabled={busy}>{busy ? t.salvando : t.salvar}</Button>
      <MoreOptions>
        {!needsName && nameField}
        <Field id="preco-incluso" label={t.incluso}>
          <textarea id="preco-incluso" className={simpleInput} rows={3} maxLength={2000} value={draft.description} onChange={e => set('description', e.target.value)} />
        </Field>
        <div className="space-y-1">
          <Select
            label={t.tempo}
            options={[{ value: '', label: t.tempoNaoDito }, ...durations.map(minutes => ({ value: String(minutes), label: formatDuration(minutes) }))]}
            value={draft.duration}
            onChange={value => set('duration', value)}
          />
          <p className="text-base text-gray-600">{t.tempoDica}</p>
        </div>
        <Field id="preco-maximo" label={t.maximo(currencySymbol())} hint={t.maximoDica} error={shown(wrong.max)}>
          <input id="preco-maximo" className={fieldLook(shown(wrong.max))} inputMode="decimal" value={draft.priceMax} onChange={e => set('priceMax', e.target.value)} />
        </Field>
        <label className="flex min-h-12 items-center gap-3 text-base text-gray-800">
          <input type="checkbox" className="h-5 w-5" checked={draft.active} onChange={e => set('active', e.target.checked)} /> {t.mostrar}
        </label>
        {instantEnabled && (
          <div>
            <label className="flex min-h-12 items-center gap-3 text-base text-gray-800">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={draft.instant && single}
                disabled={!single}
                aria-describedby="preco-na-hora"
                onChange={e => set('instant', e.target.checked)}
              />{' '}
              {naHora.profissional.rotulo}
            </label>
            <p id="preco-na-hora" className="text-base text-gray-600">{single ? naHora.profissional.ajuda : naHora.profissional.falta}</p>
          </div>
        )}
        {onDelete && <DeleteButton label={t.apagar} question={t.apagarPergunta} confirmLabel={t.apagarSim} onDelete={onDelete} />}
      </MoreOptions>
      {onCancel && <LinkButton onClick={onCancel}>{t.cancelar}</LinkButton>}
    </form>
  );
};

export default PriceForm;
