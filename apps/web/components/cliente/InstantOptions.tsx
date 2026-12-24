import React from 'react';
import { naHora as t } from '../../copy/cliente/naHora';
import { formatCents } from '../../lib/money';
import type { Period } from '../../lib/tstzrange';
import type { InstantOption } from '../../services/discovery';
import Button from '../ui/Button';
import PageStatus from '../PageStatus';
import { formatDuration, formatLongDay, formatTime } from './format';

const rating = ({ rating_avg: average, rating_count: count }: InstantOption): string | null => {
  if (count === null) return null; // an occupation without public ratings
  return average === null || count === 0 ? t.semNota : t.nota(average.toFixed(1).replace('.', ','), count);
};

/** Plan SC-11: up to 3 people with a closed price and free hours. One tap on an hour chooses; the other way out is the usual request. */
export const InstantList: React.FC<{
  /** undefined while they are being looked for. */
  options: InstantOption[] | undefined;
  onPick: (option: InstantOption, slot: Period) => void;
  onProposals: () => void;
}> = ({ options, onPick, onProposals }) => (
  <div className="space-y-4">
    {options ? (
      <>
        <p className="text-base text-gray-700">{t.ajuda}</p>
        <ul className="space-y-3">
          {options.map(option => (
            <li key={option.service_id} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-base">
              <div>
                <h3 className="font-semibold text-gray-800 break-words">{option.display_name}</h3>
                <p className="text-gray-700 break-words">{option.title}</p>
                {rating(option) && <p className="text-gray-600">{rating(option)}</p>}
                <p className="font-semibold text-gray-800">{t.preco(formatCents(option.price_cents), formatDuration(option.duration_minutes))}</p>
              </div>
              <ul className="space-y-2">
                {option.slots.map(slot => (
                  <li key={slot.start.toISOString()}>
                    <Button
                      variant="simpleSecondary"
                      aria-label={t.escolher(option.display_name, formatLongDay(slot.start), formatTime(slot.start))}
                      onClick={() => onPick(option, slot)}
                    >
                      {formatLongDay(slot.start)} · {formatTime(slot.start)}
                    </Button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </>
    ) : (
      <PageStatus text={t.procurando} />
    )}
    <Button variant="simpleSecondary" onClick={onProposals}>
      {t.propostas}
    </Button>
  </div>
);

export const InstantSummary: React.FC<{ option: InstantOption; slot: Period }> = ({ option, slot }) => (
  <>
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-xl bg-gray-50 p-4 text-base">
      <dt className="text-gray-600">{t.resumo.servico}</dt>
      <dd className="font-medium text-gray-800 break-words">{option.title}</dd>
      <dt className="text-gray-600">{t.resumo.quem}</dt>
      <dd className="font-medium text-gray-800 break-words">{option.display_name}</dd>
      <dt className="text-gray-600">{t.resumo.quando}</dt>
      <dd className="font-medium text-gray-800">{t.quando(formatLongDay(slot.start), formatTime(slot.start), formatTime(slot.end))}</dd>
      <dt className="text-gray-600">{t.resumo.preco}</dt>
      <dd className="font-medium text-gray-800">{formatCents(option.price_cents)}</dd>
    </dl>
    <p className="text-base text-gray-700">{t.depois}</p>
  </>
);
