import React, { useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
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
}> = ({ providerId, fromDay, disabled = false, onPick }) => {
  const first = useAsync(
    () => firstSlots(day => availableSlots(providerId, day, SLOT_MINUTES), fromDay),
    `horarios:${providerId}:${fromDay}`,
  );
  const [otherDay, setOtherDay] = useState<string | null>(null);
  const hasAgenda = (first.data?.length ?? 0) > 0;
  const day = otherDay ?? fromDay;
  const ofDay = useAsync(
    () => (otherDay && hasAgenda ? availableSlots(providerId, otherDay, SLOT_MINUTES) : Promise.resolve([] as Period[])),
    `horarios-dia:${providerId}:${otherDay ?? ''}:${hasAgenda}`,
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
          {daySelect}
          {ofDay.loading && !ofDay.data ? (
            <PageStatus text={t.buscando} />
          ) : (ofDay.data ?? []).length === 0 ? (
            <p className="text-base text-gray-700" role="status">{t.nenhumNoDia}</p>
          ) : (
            <ul className="space-y-2">{distinctSlots(ofDay.data ?? [], 6).map(slotButton)}</ul>
          )}
        </>
      )}
    </div>
  );
};

export default SlotPicker;
