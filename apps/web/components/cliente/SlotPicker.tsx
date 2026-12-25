import React, { ReactNode, useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { focusOnMount } from '../../lib/focusOnMount';
import { saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import type { Period } from '../../lib/tstzrange';
import { useAsync } from '../../lib/useAsync';
import { availableSlots } from '../../services/discovery';
import Button from '../ui/Button';
import Select from '../ui/Select';
import ErrorAlert from '../ErrorAlert';
import PageStatus from '../PageStatus';
import { formatLongDay, formatTime } from './format';
import { DAY_PERIODS, SLOT_MINUTES, dayChoices, distinctSlots, firstSlots, periodOf } from './slotPickerModel';

const dayLabel = (day: string): string => {
  const noon = saoPauloDateTime(day, '12:00');
  return noon ? formatLongDay(noon) : day;
};

const slotLabel = (slot: Period): string => `${formatLongDay(slot.start)} · ${formatTime(slot.start)} – ${formatTime(slot.end)}`;

/**
 * Plan SC-08: the provider's real free slots, first three from the day asked on, plus "Outro dia". A provider with no
 * agenda gets the day and three periods instead. Nothing is typed: every choice is a button.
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
  /** Shown in place of the day and the period where only a free hour of the agenda will do. */
  whenFull?: ReactNode;
  /** Goes up when an hour was refused: the hours are read again, on the day already chosen. */
  round?: number;
}> = ({ providerId, fromDay, disabled = false, onPick, minutes = SLOT_MINUTES, leadMs = 0, whenFull, round = 0 }) => {
  const slotsOf = async (day: string): Promise<Period[]> => {
    const free = await availableSlots(providerId, day, minutes);
    return leadMs > 0 ? free.filter(slot => slot.start.getTime() >= Date.now() + leadMs) : free;
  };
  const wanted = `${providerId}:${minutes}:${leadMs}:${round}`;
  const first = useAsync(() => firstSlots(slotsOf, fromDay), `horarios:${wanted}:${fromDay}`);
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const hasAgenda = (first.data?.length ?? 0) > 0;
  const day = otherDay ?? fromDay;
  const ofDay = useAsync(
    () => (otherDay && hasAgenda ? slotsOf(otherDay) : Promise.resolve([] as Period[])),
    `horarios-dia:${wanted}:${otherDay ?? ''}:${hasAgenda}`,
  );

  if (first.loading && !first.data) return <PageStatus text={t.buscando} />;
  if (first.error && !first.data) return <ErrorAlert error={first.error} withAction onRetry={first.reload} />;

  const days = dayChoices(todayInSaoPaulo(), fromDay).map(value => ({ value, label: dayLabel(value) }));
  const daySelect = (
    <Select label={t.dia} options={days} value={hasAgenda ? otherDay : day} onChange={value => setOtherDay(value)} />
  );
  const slotButton = (slot: Period) => (
    <li key={slot.start.toISOString()}>
      <Button type="button" variant="simpleSecondary" disabled={disabled} onClick={() => onPick(slot)}>
        {slotLabel(slot)}
      </Button>
    </li>
  );

  if (!hasAgenda && whenFull) return <>{whenFull}</>;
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
          <ul className="space-y-2">{(first.data ?? []).map(slotButton)}</ul>
          <Button type="button" variant="simpleSecondary" disabled={disabled} onClick={() => setOtherDay(fromDay)}>
            {t.outroDia}
          </Button>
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
            <p className="text-base text-gray-700" role="status">{t.nenhumNoDia}</p>
          ) : (
            <ul className="space-y-2">{distinctSlots(ofDay.data ?? []).map(slotButton)}</ul>
          )}
        </>
      )}
    </div>
  );
};

export default SlotPicker;
