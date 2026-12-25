import React, { ReactNode, useId, useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { focusOnMount } from '../../lib/focusOnMount';
import { saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import type { Period } from '../../lib/tstzrange';
import { useAsync } from '../../lib/useAsync';
import { addDays } from '../../pages/cliente/pedidoGuiadoModel';
import { availableSlots } from '../../services/discovery';
import Button from '../ui/Button';
import Select from '../ui/Select';
import ErrorAlert from '../ErrorAlert';
import PageStatus from '../PageStatus';
import { simpleInput, simpleLabel } from '../ui/classes';
import { formatLongDay, formatTime } from './format';
import { DAY_PERIODS, SEARCH_DAYS, SLOT_MINUTES, dayChoices, distinctSlots, firstSlots, periodOf } from './slotPickerModel';

const dayLabel = (day: string): string => {
  const noon = saoPauloDateTime(day, '12:00');
  return noon ? formatLongDay(noon) : day;
};

const hoursLabel = (slot: Period): string => `${formatTime(slot.start)} – ${formatTime(slot.end)}`;
const slotLabel = (slot: Period): string => `${formatLongDay(slot.start)} · ${hoursLabel(slot)}`;

/**
 * Plan SC-08: the provider's real free slots, first three from the day asked on, plus "Outro dia". A provider with no
 * agenda gets the day and three periods instead. Nothing is typed: every choice is a button, or a day of the calendar.
 */
const SlotPicker: React.FC<{
  providerId: string;
  fromDay: string;
  disabled?: boolean;
  onPick: (period: Period) => void;
  /** Length of the service, when it is known. */
  minutes?: number;
  /** Hours that start sooner than this from now are not offered. */
  leadMs?: number;
  /**
   * The page of one professional, where only a free hour of the agenda will do: what to say when the next days are
   * full, the way to other professionals, and the last day that can be booked. "Outro dia" is then a calendar, with
   * every free hour of the day.
   */
  agenda?: { full: string; others: ReactNode; lastDay: string };
  /** Goes up when an hour was refused: the hours are read again, on the day already chosen. */
  round?: number;
}> = ({ providerId, fromDay, disabled = false, onPick, minutes = SLOT_MINUTES, leadMs = 0, agenda, round = 0 }) => {
  const dayId = useId();
  const slotsOf = async (day: string): Promise<Period[]> => {
    const free = await availableSlots(providerId, day, minutes);
    return leadMs > 0 ? free.filter(slot => slot.start.getTime() >= Date.now() + leadMs) : free;
  };
  const wanted = `${providerId}:${minutes}:${leadMs}:${round}`;
  const first = useAsync(() => firstSlots(slotsOf, fromDay), `horarios:${wanted}:${fromDay}`);
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const hasAgenda = (first.data?.length ?? 0) > 0 || (!!agenda && otherDay !== null);
  const day = otherDay ?? fromDay;
  // Typed, a date passes by years that do not exist ("0002") before it is whole
  const asked = otherDay && (!agenda || (otherDay >= todayInSaoPaulo() && otherDay <= agenda.lastDay)) ? otherDay : null;
  const ofDay = useAsync(
    () => (asked && hasAgenda ? slotsOf(asked) : Promise.resolve([] as Period[])),
    `horarios-dia:${wanted}:${asked ?? ''}:${hasAgenda}`,
  );

  if (first.loading && !first.data) return <PageStatus text={t.buscando} />;
  if (first.error && !first.data) return <ErrorAlert error={first.error} withAction onRetry={first.reload} />;

  const days = dayChoices(todayInSaoPaulo(), fromDay).map(value => ({ value, label: dayLabel(value) }));
  const daySelect = agenda ? (
    <div>
      <label htmlFor={dayId} className={simpleLabel}>{t.dia}</label>
      <input
        id={dayId}
        type="date"
        min={todayInSaoPaulo()}
        max={agenda.lastDay}
        className={simpleInput}
        value={day}
        onChange={event => setOtherDay(event.target.value)}
      />
    </div>
  ) : (
    <Select label={t.dia} options={days} value={hasAgenda ? otherDay : day} onChange={value => setOtherDay(value)} />
  );
  const slotButton = (label: (slot: Period) => string) => (slot: Period) => (
    <li key={slot.start.toISOString()}>
      <Button type="button" variant="simpleSecondary" disabled={disabled} onClick={() => onPick(slot)}>
        {label(slot)}
      </Button>
    </li>
  );

  const askDay = (from: string, label: string) => (
    <Button type="button" variant="simpleSecondary" disabled={disabled} onClick={() => setOtherDay(from)}>
      {label}
    </Button>
  );

  // The calendar opens on the first day that was not looked at
  if (!hasAgenda && agenda) {
    return (
      <div className="space-y-4">
        <p>{agenda.full}</p>
        {agenda.others}
        {askDay(addDays(fromDay, SEARCH_DAYS), t.outroDia)}
      </div>
    );
  }
  if (!hasAgenda) {
    const periods = DAY_PERIODS.flatMap(period => {
      const slot = periodOf(day, period);
      return slot ? [{ period, slot }] : [];
    });
    return (
      <div className="space-y-3">
        <p className="text-base text-gray-700">{t.semAgenda}</p>
        {daySelect}
        {periods.length === 0 ? (
          <p className="text-base text-gray-700" role="status">{t.nenhumNoDia}</p>
        ) : (
          <ul className="space-y-2" aria-label={dayLabel(day)}>
            {periods.map(({ period, slot }) => (
              <li key={period}>
                <Button type="button" variant="simpleSecondary" disabled={disabled} onClick={() => onPick(slot)}>
                  {t.periodos[period]}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-base font-semibold text-gray-800">{t.horariosLivres}</p>
      {otherDay === null ? (
        <>
          <ul className="space-y-2">{(first.data ?? []).map(slotButton(slotLabel))}</ul>
          {askDay(fromDay, agenda ? t.outroHorario : t.outroDia)}
        </>
      ) : (
        <>
          {/* It took the place of the button that was tapped */}
          <div ref={focusOnMount} tabIndex={-1} className="outline-hidden">{daySelect}</div>
          {ofDay.loading && !ofDay.data ? (
            <PageStatus text={t.buscando} />
          ) : ofDay.error && !ofDay.data ? (
            <ErrorAlert error={ofDay.error} withAction onRetry={ofDay.reload} />
          ) : (ofDay.data ?? []).length === 0 ? (
            <>
              <p className="text-base text-gray-700" role="status">{otherDay && t.nenhumNoDia}</p>
              {otherDay && agenda?.others}
            </>
          ) : agenda ? (
            <ul className="grid grid-cols-2 gap-2" aria-label={dayLabel(day)}>{(ofDay.data ?? []).map(slotButton(hoursLabel))}</ul>
          ) : (
            <ul className="space-y-2">{distinctSlots(ofDay.data ?? []).map(slotButton(slotLabel))}</ul>
          )}
        </>
      )}
    </div>
  );
};

export default SlotPicker;
