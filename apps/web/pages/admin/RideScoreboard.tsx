import { lazy, Suspense, useState } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { secondaryButton } from '../../components/admin/styles';
import { Card } from '../../components/admin/ui';
import { usePoll } from '../../components/mobility/modes/modeState';
import { o17Scoreboard, type ScorePar, type Scoreboard } from '../../services/o17Scoreboard';

// The three results of O17 side by side (DD126). The PAR table is read here; the journeys and the
// forms are chunks of their own, read only when their panel is opened.

const PANELS = [
  { id: 'jornadas', label: 'Jornadas e critérios', Panel: lazy(() => import('./RideScoreboardJourneys')) },
  { id: 'denominador', label: 'Denominador local', Panel: lazy(() => import('./RideScoreboardCriteria')) },
  { id: 'evidencias', label: 'Aceites, provas e disponibilidade', Panel: lazy(() => import('./RideScoreboardEvidence')) },
];

// O17 v1 weights, in stage order. Stages and their denominators come from the scoreboard RPC.
const TECHNICAL_WEIGHTS = [20, 20, 20, 15, 10, 15];

function TechnicalScore({ board }: { board: Scoreboard }) {
  const stages = board.stages.map((stage) => ({
    ...stage,
    accepted: board.pars.filter((par) => par.stage === stage.stage && par.accepted).length,
  }));
  const accepted = stages.reduce((total, stage) => total + stage.accepted, 0);
  const points = stages.reduce((total, stage) => (
    total + (TECHNICAL_WEIGHTS[stage.stage - 1] ?? 0) * stage.accepted / stage.total
  ), 0);

  return (
    <Card className="space-y-2">
      <h2 className="font-semibold text-gray-900">Progresso técnico O17</h2>
      <p className="text-3xl font-bold text-gray-900">
        {points.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}{' '}
        <span className="text-base font-normal text-gray-700">de 100 pontos</span>
      </p>
      <p className="text-sm text-gray-700">{accepted} de {board.total} critérios com aceite registrado</p>
      <p className="text-sm text-gray-700">
        {stages.map((stage) => `Etapa ${stage.stage}: ${stage.accepted}/${stage.total} aceitos`).join(' · ')}
      </p>
    </Card>
  );
}

const acceptanceText = (par: ScorePar) => {
  const last = par.acceptances[par.acceptances.length - 1];
  if (!last) return 'Sem aceite';
  const count = par.acceptances.length === 1 ? '1 aceite' : `${par.acceptances.length} aceites`;
  return `${count} · último ${last.git_sha.slice(0, 12)} (${last.platform})`;
};
const proofText = (par: ScorePar) =>
  par.criteria === 0
    ? 'Sem critério local'
    : `${par.live_proofs} de ${par.criteria} com prova real${par.rehearsal_proofs ? ` · ${par.rehearsal_proofs} em ensaio` : ''}`;
const availabilityText = (par: ScorePar) =>
  par.criteria === 0 ? '—' : `${par.available} de ${par.criteria} disponíveis · ${par.first_trips} com primeira viagem real`;

function ParTable({ board }: { board: Scoreboard }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <caption className="pb-2 text-left font-semibold text-gray-900">Três resultados por ID</caption>
        <thead>
          <tr className="border-b border-gray-200">
            <th scope="col" className="py-2 pr-3">ID</th>
            <th scope="col" className="py-2 pr-3">Aceite técnico</th>
            <th scope="col" className="py-2 pr-3">Prova externa</th>
            <th scope="col" className="py-2 pr-3">Disponibilidade comercial</th>
            <th scope="col" className="py-2">Placar global</th>
          </tr>
        </thead>
        <tbody>
          {board.pars.map((par) => (
            <tr key={par.id} className="border-b border-gray-100 align-top">
              <th scope="row" className="py-2 pr-3 font-medium">
                {par.id}
                <span className="block font-normal text-gray-600">{par.title}</span>
              </th>
              <td className="py-2 pr-3">{acceptanceText(par)}</td>
              <td className="py-2 pr-3">
                {proofText(par)}
                {par.excluded > 0 && <span className="block text-gray-600">{par.excluded} excluído(s) com motivo</span>}
              </td>
              <td className="py-2 pr-3">{availabilityText(par)}</td>
              <td className="py-2">
                {par.credited ? 'Creditado' : 'Não creditado'}
                {par.missing_modalities.length > 0 && (
                  <span className="block text-gray-600">Falta critério de {par.missing_modalities.join(' e ')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** /admin/corridas/placar: the O17 scoreboard. */
export default function RideScoreboard() {
  const result = usePoll(o17Scoreboard.read, 'o17-placar');
  const [open, setOpen] = useState<string | null>(null);
  const board = result.data;
  const chosen = PANELS.find((panel) => panel.id === open);
  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Placar da paridade de mobilidade</h1>
        <button type="button" className={secondaryButton} disabled={result.loading} onClick={result.reload}>
          Atualizar
        </button>
      </div>
      <ErrorAlert error={result.error} />
      {!board && result.loading && <p role="status">Consultando o placar…</p>}
      {board && (
        <>
          <TechnicalScore board={board} />
          <Card className="space-y-2">
            <h2 className="font-semibold text-gray-900">Placar global</h2>
            <p className="text-3xl font-bold text-gray-900">
              {board.score} <span className="text-base font-normal text-gray-700">IDs creditados</span>
            </p>
            <p className="text-sm text-gray-700">
              Um ID só é creditado com aceite técnico, um critério local para cada modalidade da linha e prova no
              ambiente real em todos os critérios dele, fora os excluídos com motivo. Prova de ensaio, aceite técnico
              sozinho ou prova de outro recorte não creditam o ID.
            </p>
            {board.environment !== 'live' && (
              <p className="text-sm text-gray-700">
                Esta implantação é de ensaio: ela não recebe prova do ambiente real e o placar global não credita IDs.
              </p>
            )}
            <p className="text-sm text-gray-700">
              {board.stages.map((stage) => `Etapa ${stage.stage}: ${stage.credited}/${stage.total}`).join(' · ')}
            </p>
          </Card>
          <Card>
            <ParTable board={board} />
          </Card>
          <section aria-labelledby="placar-paineis" className="space-y-3">
            <h2 id="placar-paineis" className="text-lg font-semibold text-gray-900">
              Registros do placar
            </h2>
            <p className="text-sm text-gray-700">
              Cada registro leva a referência do documento conferido e fica na auditoria. Não use nomes nem dados
              pessoais.
            </p>
            <div className="flex flex-wrap gap-2">
              {PANELS.map((panel) => (
                <button
                  key={panel.id}
                  type="button"
                  className={secondaryButton}
                  aria-pressed={open === panel.id}
                  onClick={() => setOpen(open === panel.id ? null : panel.id)}
                >
                  {panel.label}
                </button>
              ))}
            </div>
            {chosen && (
              <Card>
                <Suspense fallback={<p role="status">Carregando…</p>}>
                  <chosen.Panel board={board} reload={result.reload} />
                </Suspense>
              </Card>
            )}
          </section>
        </>
      )}
    </main>
  );
}
