import { useState } from 'react';
import { useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { proximidade as t } from '../../../copy/admin/proximidade';
import { liveOf, rideActivation, type ActivationOverview, type ProximityState } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { DisableForm, ProposeFrame, type PanelProps } from './ui';
import { useEvidence } from './useEvidence';

// "Despacho por posição" (plan DM-03, 20261222210001): per market, the nearest driver first instead of the areas.

function ProposeProximity({ market, reload }: PanelProps & { market: string }) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [problem, setProblem] = useState('');
  function submit() {
    setProblem(evidence.problem);
    if (evidence.problem) return;
    const input = { domain: 'proximity', target: { market }, payload: {}, evidenceRef: evidence.ref, validUntil: evidence.instant! };
    void action.run('proximity:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `${t.enviada} ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id={'liberacao-proximidade-' + market}
      title={t.propor}
      intro={t.intro}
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
      {evidence.fields('proximidade-' + market)}
    </ProposeFrame>
  );
}

export default function ProximityPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const markets = liveOf<ProximityState[]>(overview, 'proximity') ?? [];
  return (
    <div className="space-y-6">
      {markets.length === 0 && <p className="text-sm text-gray-700">{t.semDado}</p>}
      {markets.map((m) => (
        <section key={m.market} aria-label={t.praca(m.market)} className="space-y-3">
          <h3 className="text-lg font-semibold text-gray-900">{t.praca(m.market)}</h3>
          <p className="text-sm text-gray-700">{m.enabled ? (m.valid_until ? t.ligadoAte(whenSP(m.valid_until)) : t.ligadoSemData) : t.desligado}</p>
          <p className="text-sm text-gray-700">{t.regra(m.offer_seconds, m.max_candidates, m.radius_m)}</p>
          {m.enabled && <DisableForm id={'proximidade-desligar-' + m.market} domain="proximity" target={{ market: m.market }} what={t.oque} reload={reload} />}
          {m.location ? <ProposeProximity market={m.market} reload={reload} /> : <p className="text-sm text-gray-700">{t.semPosicao}</p>}
        </section>
      ))}
    </div>
  );
}
