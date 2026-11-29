import { EmptyState } from '../../components/admin/ui';
import { whenSP } from '../../components/mobility/modes/modeState';
import type { ScoreCriterion, Scoreboard } from '../../services/o17Scoreboard';
import { dayText, MARKETS, PLATFORMS } from './rideScoreboardFormat';

// Results 2 and 3 per journey (country, city, market) and criterion, on the frozen denominator.

const ENVIRONMENTS = { simulation: 'ensaio', live: 'ambiente real' } as const;

function proofCell(c: ScoreCriterion) {
  if (c.proofs.length === 0) return 'Sem prova';
  return c.proofs
    .map((p) => `${ENVIRONMENTS[p.environment]} · ${p.responsible_role} · ${p.document_ref} · ${dayText(p.proved_on)}`)
    .join('; ');
}
function availabilityCell(c: ScoreCriterion) {
  const last = c.availability[c.availability.length - 1];
  if (!last) return 'Sem disponibilidade registrada';
  return `${whenSP(last.authorized_from)} a ${whenSP(last.authorized_until)} · suporte ${last.support_hours}${
    last.current ? '' : ' · fora do intervalo agora'
  }`;
}
function firstTripCell(c: ScoreCriterion) {
  const trip = c.availability.find((a) => a.first_real_trip_on);
  return trip ? dayText(trip.first_real_trip_on) : 'Sem primeira viagem real';
}

export default function RideScoreboardJourneys({ board }: { board: Scoreboard; reload: () => void }) {
  if (board.journeys.length === 0)
    return <EmptyState>Nenhum critério local cadastrado. Cadastre o denominador em “Denominador local”.</EmptyState>;
  return (
    <div className="space-y-6">
      {board.journeys.map((journey) => {
        const name = `${journey.country} · ${journey.city} · ${MARKETS[journey.market]}`;
        const headingId = `jornada-${journey.country}-${journey.city}-${journey.market}`.replace(/\s+/g, '-');
        return (
          <section key={name} aria-labelledby={headingId} className="space-y-2">
            <h3 id={headingId} className="text-lg font-semibold text-gray-900">
              {name}
            </h3>
            <p className="text-sm text-gray-700">
              {journey.freeze
                ? `Denominador congelado em ${whenSP(journey.freeze.frozen_at)} pelo ato ${journey.freeze.reference}, com ${journey.freeze.criteria} critérios.`
                : 'Denominador em rascunho: ainda não congelado, sem provas.'}{' '}
              {journey.denominator} no denominador · {journey.excluded} excluídos · {journey.live_proofs} com prova real ·{' '}
              {journey.available} disponíveis · {journey.first_trips} com primeira viagem real
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <caption className="sr-only">Critérios de {name}</caption>
                <thead>
                  <tr className="border-b border-gray-200">
                    <th scope="col" className="py-2 pr-3">Critério</th>
                    <th scope="col" className="py-2 pr-3">Prova externa</th>
                    <th scope="col" className="py-2 pr-3">Disponibilidade comercial</th>
                    <th scope="col" className="py-2">Primeira viagem real</th>
                  </tr>
                </thead>
                <tbody>
                  {journey.criteria.map((c) => (
                    <tr key={c.id} className="border-b border-gray-100 align-top">
                      <th scope="row" className="py-2 pr-3 font-medium">
                        {c.par_id} · {c.subcapability}
                        <span className="block font-normal text-gray-600">
                          {PLATFORMS[c.platform]}
                          {c.modality ? ' · ' + c.modality : ''}
                          {c.excluded ? ` · excluído: ${c.excluded_reason}` : ''}
                        </span>
                      </th>
                      <td className="py-2 pr-3">{proofCell(c)}</td>
                      <td className="py-2 pr-3">{availabilityCell(c)}</td>
                      <td className="py-2">{firstTripCell(c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
