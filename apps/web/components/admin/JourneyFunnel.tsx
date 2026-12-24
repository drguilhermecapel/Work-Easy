import React from 'react';
import { loadPublicSettings } from '../../config/features';
import { duration, funil as t } from '../../copy/admin/funil';
import { useAsync } from '../../lib/useAsync';
import { getJourneyFunnel, getSearchMisses } from '../../services/admin';
import ErrorAlert from '../ErrorAlert';
import { Card } from './ui';

const label = (map: Record<string, string>, key: string): string => map[key] ?? key;

/** Where people stop in each journey (admin_journey_funnel, plan FD-01), for the same period as the daily funnel. */
export const JourneyFunnel: React.FC<{ fromDay: string; toDay: string }> = ({ fromDay, toDay }) => {
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const funnel = useAsync(() => getJourneyFunnel(fromDay, toDay), `${fromDay}|${toDay}`);
  const counting = settings.data?.searchMissLogEnabled ?? false;
  const misses = useAsync(() => (counting ? getSearchMisses(fromDay, toDay) : Promise.resolve(null)), `${counting}|${fromDay}|${toDay}`);
  const rows = funnel.data ?? [];
  const dropped = rows[0]?.dropped ?? 0;

  return (
    <section aria-labelledby="painel-onde-param" className="space-y-3">
      <h2 id="painel-onde-param" className="text-lg font-bold text-gray-800">{t.title}</h2>
      <p className="text-sm text-gray-600">{t.intro}</p>
      {settings.data && !settings.data.journeyTrackingEnabled && <p className="text-sm text-amber-800">{t.off}</p>}
      <ErrorAlert error={funnel.error} />
      <Card>
        {funnel.loading && !funnel.data ? (
          <p role="status" className="text-sm text-gray-500">{t.loading}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">{t.empty}</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t.caption}>
            <table className="w-full text-sm">
              <caption className="sr-only">{t.caption}</caption>
              <thead>
                <tr className="text-xs text-gray-500">
                  <th scope="col" className="text-left font-medium py-1 pr-3">{t.columns.journey}</th>
                  <th scope="col" className="text-left font-medium py-1 pr-3">{t.columns.step}</th>
                  <th scope="col" className="text-right font-medium py-1 pl-3">{t.columns.starts}</th>
                  <th scope="col" className="text-right font-medium py-1 pl-3">{t.columns.finishes}</th>
                  <th scope="col" className="text-right font-medium py-1 pl-3">{t.columns.abandons}</th>
                  <th scope="col" className="text-right font-medium py-1 pl-3">{t.columns.median}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map(row => (
                  <tr key={`${row.journey}:${row.step}`}>
                    <th scope="row" className="text-left font-medium py-1.5 pr-3">{label(t.journeys, row.journey)}</th>
                    <td className="py-1.5 pr-3">{label(t.steps, row.step)}</td>
                    <td className="text-right tabular-nums py-1.5 pl-3">{row.starts}</td>
                    <td className="text-right tabular-nums py-1.5 pl-3">{row.finishes}</td>
                    <td className="text-right tabular-nums py-1.5 pl-3">{row.abandons}</td>
                    <td className="text-right tabular-nums py-1.5 pl-3">{row.medianSeconds === null ? t.noTime : duration(row.medianSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {dropped > 0 && (
        <p className="text-sm text-amber-800">
          {t.dropped} {dropped}
        </p>
      )}
      <ErrorAlert error={misses.error} />
      {misses.data && (
        <Card>
          <h3 className="font-semibold text-gray-800">{t.buscas.title}</h3>
          {misses.data.terms.length === 0 ? (
            <p className="text-sm text-gray-600">{t.buscas.empty}</p>
          ) : (
            <ul className="text-sm text-gray-700">
              {misses.data.terms.map(row => <li key={row.term}>{row.term}: {row.total}</li>)}
            </ul>
          )}
          {misses.data.rare > 0 && <p className="text-sm text-gray-600">{t.buscas.rare} {misses.data.rare}</p>}
        </Card>
      )}
    </section>
  );
};
