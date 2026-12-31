import React, { useId, useRef, useState } from 'react';
import { pedido } from '../../copy/cliente/pedido';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { focusOnMount } from '../../lib/focusOnMount';
import { todayInSaoPaulo } from '../../lib/timezone';
import { chosenDay } from '../../pages/cliente/meusServicosList';
import { EMPTY_GUIDED, whenToKeep } from '../../pages/cliente/pedidoGuiadoModel';
import { descriptionOf, placeName, whenInWords, writtenWords } from '../../pages/cliente/pedidoVivoModel';
import { DESCRIPTION_MAX, WANTED_PERIODS, updateRequest, type RequestChanges, type WantedPeriod } from '../../services/requests';
import type { RequestRow } from '../../services/types';
import ErrorAlert from '../ErrorAlert';
import FieldError from '../FieldError';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import { cardClassRoomy, simpleInput, simpleLabel } from '../ui/classes';

/**
 * Changes an open request. Only what the person changed is sent: the box shows her own words, never the line the app
 * wrote in their place, and "O quanto antes" stays until she picks a day.
 */
const EditRequestForm: React.FC<{
  request: RequestRow;
  occupationName: string;
  neighborhoodName: string;
  /** An answer came, or somebody is being called right now: the database does not change the description. */
  locked: boolean;
  /** With the request as it was saved, or null when nothing changed. */
  onDone: (saved: RequestRow | null) => void;
}> = ({ request, occupationName, neighborhoodName, locked, onDone }) => {
  const id = useId();
  const today = todayInSaoPaulo();
  const written = writtenWords(request.description, occupationName, neighborhoodName);
  const place = placeName(request.description, occupationName, neighborhoodName);
  const savedDay = chosenDay(request);
  const when = whenInWords(request);
  const [words, setWords] = useState(written);
  const [day, setDay] = useState(savedDay && savedDay >= today ? savedDay : '');
  const [period, setPeriod] = useState<WantedPeriod>(WANTED_PERIODS.find(value => value === request.wanted_period) ?? 'qualquer');
  // Until she touches the box: "O quanto antes" was what made it urgent, and with a day it no longer is
  const [urgentChoice, setUrgentChoice] = useState<boolean | null>(null);
  const urgent = urgentChoice ?? (request.urgent && !(day && request.wanted_day && !savedDay));
  const [dayPassed, setDayPassed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const dayField = useRef<HTMLInputElement>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    // The calendar of the phone does not offer a past day, but one can be typed
    if (day && day < today) {
      setDayPassed(true);
      dayField.current?.focus();
      return;
    }
    const text = words.trim();
    const changes: RequestChanges = {
      ...(!locked && text !== written ? { description: descriptionOf(text, occupationName, neighborhoodName, place) } : {}),
      ...(urgent !== request.urgent ? { urgent } : {}),
      ...(day && (day !== savedDay || period !== request.wanted_period)
        ? { wantedDay: day, wantedPeriod: period, preferredDates: whenToKeep({ ...EMPTY_GUIDED, when: 'day', day, period }, today) }
        : {}),
    };
    if (Object.keys(changes).length === 0) {
      onDone(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onDone(await updateRequest(request.id, changes));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className={`${cardClassRoomy} space-y-4`}>
      <h2 ref={focusOnMount} tabIndex={-1} className="text-lg font-bold text-gray-800 focus:outline-hidden">
        {t.editarTitulo}
      </h2>
      <div>
        <label htmlFor={`${id}-dia`} className={simpleLabel}>
          {t.dia}
        </label>
        <input
          ref={dayField}
          id={`${id}-dia`}
          type="date"
          min={today}
          className={simpleInput}
          aria-invalid={dayPassed || undefined}
          aria-describedby={dayPassed ? `${id}-dia-erro` : !day && when ? `${id}-dia-ajuda` : undefined}
          value={day}
          onChange={e => {
            setDay(e.target.value);
            setDayPassed(false);
          }}
        />
        {dayPassed && <FieldError id={`${id}-dia-erro`}>{t.diaPassou}</FieldError>}
        {!day && when && (
          <p id={`${id}-dia-ajuda`} className="mt-1 text-base text-gray-600">
            {t.diaFica(when)}
          </p>
        )}
      </div>
      {day && (
        <Chips
          legend={t.periodo}
          options={WANTED_PERIODS.map(value => ({ value, label: pedido.periodos[value] }))}
          value={period}
          onChange={value => setPeriod(value as WantedPeriod)}
        />
      )}
      <label className="flex min-h-12 items-center gap-3 text-base text-gray-800">
        <input type="checkbox" className="h-5 w-5" checked={urgent} onChange={e => setUrgentChoice(e.target.checked)} />
        {t.urgente}
      </label>
      {locked ? (
        <p className="text-base text-gray-600">{t.descricaoTravada}</p>
      ) : (
        <div>
          <label htmlFor={`${id}-texto`} className={simpleLabel}>
            {written ? t.contou : pedido.mais}
          </label>
          <textarea
            id={`${id}-texto`}
            className={`${simpleInput} min-h-24`}
            maxLength={DESCRIPTION_MAX}
            aria-describedby={`${id}-texto-ajuda`}
            value={words}
            onChange={e => setWords(e.target.value)}
          />
          <p id={`${id}-texto-ajuda`} className="mt-1 text-base text-gray-600">
            {pedido.maisAjuda}
          </p>
        </div>
      )}
      <ErrorAlert error={error} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="submit" variant="simple" disabled={busy}>
          {busy ? t.salvando : t.salvar}
        </Button>
        <Button variant="simpleSecondary" disabled={busy} onClick={() => onDone(null)}>
          {t.voltar}
        </Button>
      </div>
    </form>
  );
};

export default EditRequestForm;
