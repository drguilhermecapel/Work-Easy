import { lazy, Suspense, useState } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { secondaryButton } from '../../components/admin/styles';
import { Card } from '../../components/admin/ui';
import { usePoll } from '../../components/mobility/modes/modeState';
import { carroNoMapa, proximidade } from '../../copy/admin/proximidade';
import { rideActivation } from '../../services/rideActivation';

// /admin/corridas/liberacao: the live activation records with four eyes. Each domain is a chunk
// of its own, read only when its panel is opened.

const PANELS = [
  { id: 'propostas', label: 'Propostas e decisões', Panel: lazy(() => import('./rideActivation/ProposalsPanel')) },
  { id: 'areas', label: 'Áreas do corredor', Panel: lazy(() => import('./rideActivation/AreaPanel')) },
  { id: 'modalidades', label: 'Modalidades da praça', Panel: lazy(() => import('./rideActivation/ModalityPanel')) },
  { id: 'rede', label: 'Chaves da rede', Panel: lazy(() => import('./rideActivation/NetworkPanel')) },
  { id: 'seguro', label: 'Seguro do corredor', Panel: lazy(() => import('./rideActivation/SafetyPanel')) },
  { id: 'plantao', label: 'Plantão titular e suplente', Panel: lazy(() => import('./rideActivation/StaffingPanel')) },
  { id: 'psp', label: 'PSP e liberação financeira', Panel: lazy(() => import('./rideActivation/PspPanel')) },
  { id: 'meios', label: 'Meios de pagamento', Panel: lazy(() => import('./rideActivation/MethodsPanel')) },
  { id: 'recebimento-frota', label: 'Recebimento da frota', Panel: lazy(() => import('./rideActivation/FleetReceivingPanel')) },
  { id: 'empresas', label: 'Cobrança de empresas', Panel: lazy(() => import('./rideActivation/OrgBillingPanel')) },
  { id: 'outros-aplicativos', label: 'Outros aplicativos', Panel: lazy(() => import('./rideActivation/ExternalAppsPanel')) },
  { id: 'sinais', label: 'Sinais da corrida', Panel: lazy(() => import('./rideActivation/SignalsPanel')) },
  { id: 'proximidade', label: proximidade.titulo, Panel: lazy(() => import('./rideActivation/ProximityPanel')) },
  { id: 'carro-no-mapa', label: carroNoMapa.titulo, Panel: lazy(() => import('./rideActivation/ProximityPanel').then(module => ({ default: module.LivePositionPanel }))) },
];

export default function RideActivation() {
  const result = usePoll(rideActivation.overview, 'ride-activation', 20_000);
  const [open, setOpen] = useState('propostas');
  const overview = result.data;
  const chosen = PANELS.find((panel) => panel.id === open);
  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Liberação do turno</h1>
        <button type="button" className={secondaryButton} disabled={result.loading} onClick={result.reload}>
          Atualizar
        </button>
      </div>
      <ErrorAlert error={result.error} />
      {!overview && result.loading && <p role="status">Consultando os registros de liberação…</p>}
      {overview && (
        <>
          <Card className="space-y-2">
            <p className="text-sm text-gray-700">
              Ligar ou ampliar algo no ambiente real é uma proposta: ela só vale quando outro administrador financeiro ativo
              aprova, vendo o antes e o depois. Desligar vale na hora, por um administrador, com motivo. Toda proposta leva
              a referência da evidência arquivada e uma validade. Não use nomes nem dados pessoais nas referências.
            </p>
            <p className="text-sm text-gray-700">
              {overview.pending.length === 0
                ? 'Nenhuma proposta pendente.'
                : overview.pending.length === 1
                  ? '1 proposta pendente.'
                  : `${overview.pending.length} propostas pendentes.`}
            </p>
            {overview.environment !== 'live' && (
              <p className="text-sm text-gray-700">
                Esta implantação é de ensaio: os registros do ambiente real ficam gravados, mas só valem numa implantação
                real.
              </p>
            )}
            {overview.active_admins < 2 && (
              <p className="text-sm font-semibold text-amber-900">
                Há só um administrador ativo: nenhuma proposta pode ser aprovada até haver um segundo.
              </p>
            )}
          </Card>
          <section aria-labelledby="liberacao-paineis" className="space-y-3">
            <h2 id="liberacao-paineis" className="text-lg font-semibold text-gray-900">
              Registros do ambiente real
            </h2>
            <div className="flex flex-wrap gap-2">
              {PANELS.map((panel) => (
                <button
                  key={panel.id}
                  type="button"
                  className={secondaryButton}
                  aria-pressed={open === panel.id}
                  onClick={() => setOpen(panel.id)}
                >
                  {panel.label}
                </button>
              ))}
            </div>
            {chosen && (
              <Card>
                <Suspense fallback={<p role="status">Carregando…</p>}>
                  <chosen.Panel overview={overview} reload={result.reload} />
                </Suspense>
              </Card>
            )}
          </section>
        </>
      )}
    </main>
  );
}
