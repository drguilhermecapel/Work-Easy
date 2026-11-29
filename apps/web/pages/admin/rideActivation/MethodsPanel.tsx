import { useState } from 'react';
import { inputClass } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { useModeAction } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { Facts, StopForm, type PspLive } from './PspPanel';
import { useEvidence } from './useEvidence';
import { ProposeFrame, type PanelProps } from './ui';

// Payment methods (domain "method" of 20261128100703): the live Pix release of a corridor
// direction. Only Pix is accepted in the real environment; card and the other methods stay off.

export interface MethodRelease {
  origin: string;
  destination: string;
  method: string;
  evidence_ref: string;
  valid_from: string;
  valid_until: string;
  active: boolean;
}

function ProposePix({ corridors, reload }: PanelProps & { corridors: PspLive['corridors'] }) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const open = corridors.filter((c) => c.active);
  const [chosen, setChosen] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    const corridor = open.find((c) => c.origin + '→' + c.destination === chosen);
    if (!corridor) return setProblem('Escolha o sentido do corredor.');
    if (evidence.problem) return setProblem(evidence.problem);
    if (Date.parse(evidence.instant!) > Date.parse(corridor.valid_until))
      return setProblem('A liberação Pix não pode passar da validade do sentido no PSP.');
    setProblem('');
    const input = {
      domain: 'method',
      target: {
        origin: corridor.origin,
        destination: corridor.destination,
        method: 'pix',
      },
      payload: {},
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('method:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta de Pix para ${corridor.origin} → ${corridor.destination} enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-pix"
      title="Propor Pix no sentido do corredor"
      intro="A evidência é a homologação do Pix no PSP. Ampliar a validade de um Pix em vigor também é proposta."
      busy={action.busy}
      onSubmit={submit}
      message={
        <>
          {problem && (
            <p role="alert" className="text-sm text-red-700">
              {problem}
            </p>
          )}
          {action.message}
        </>
      }
    >
      <Field
        id="pix-sentido"
        label="Sentido do corredor"
        hint={open.length === 0 ? 'Nenhum sentido em vigor no PSP: registre o sentido antes.' : undefined}
      >
        <select id="pix-sentido" className={inputClass} value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="">Escolha</option>
          {open.map((c) => (
            <option key={c.origin + '→' + c.destination} value={c.origin + '→' + c.destination}>
              {c.origin} → {c.destination}
            </option>
          ))}
        </select>
      </Field>
      <div />
      {evidence.fields('pix')}
    </ProposeFrame>
  );
}

export default function MethodsPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const releases = liveOf<MethodRelease[]>(overview, 'method') ?? [];
  const corridors = liveOf<PspLive>(overview, 'psp')?.corridors ?? [];
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-meios" className="space-y-3">
        <h3 id="liberacao-meios" className="text-lg font-semibold text-gray-900">
          Meios de pagamento no ambiente real
        </h3>
        <p className="text-sm text-gray-700">
          Só o Pix pode ser liberado no ambiente real por este console. Cartão e os demais meios seguem desligados.
        </p>
        {releases.length === 0 && <p className="text-sm text-gray-700">Nenhum meio de pagamento liberado no ambiente real.</p>}
        {releases.map((r) => (
          <div key={r.origin + r.destination + r.method + r.valid_from} className="space-y-2 rounded-xl border border-gray-200 p-4">
            <Facts title={`${r.method === 'pix' ? 'Pix' : r.method} · ${r.origin} → ${r.destination}`} state={r} />
            {r.active && (
              <StopForm
                id={'meio-parar-' + r.origin + '-' + r.destination + '-' + r.method}
                domain="method"
                target={{
                  origin: r.origin,
                  destination: r.destination,
                  method: r.method,
                }}
                what={'o ' + (r.method === 'pix' ? 'Pix' : r.method) + ' de ' + r.origin + ' → ' + r.destination}
                reload={reload}
              />
            )}
          </div>
        ))}
      </section>
      <ProposePix corridors={corridors} reload={reload} />
    </div>
  );
}
