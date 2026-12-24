import { useState } from 'react';
import { useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { carroNoMapa, proximidade } from '../../../copy/admin/proximidade';
import { liveOf, rideActivation, type ActivationOverview, type LivePositionState, type ProximityState } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { DisableForm, ProposeFrame, type PanelProps } from './ui';
import { useEvidence } from './useEvidence';

// "Despacho por posição" (plan DM-03, 20261222210001): per market, the nearest driver first instead of the areas.
// "Carro no mapa desde o aceite" (plan DM-06, 20261222240001) is turned on and off in the same way.

const KINDS = {
  proximity: { t: proximidade, id: 'proximidade-' },
  live_position: { t: carroNoMapa, id: 'carro-no-mapa-' },
};
type Kind = keyof typeof KINDS;

function ProposeProximity({ kind, market, reload }: PanelProps & { kind: Kind; market: string }) {
  const { t, id } = KINDS[kind];
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [problem, setProblem] = useState('');
  function submit() {
    setProblem(evidence.problem);
    if (evidence.problem) return;
    const input = { domain: kind, target: { market }, payload: {}, evidenceRef: evidence.ref, validUntil: evidence.instant! };
    void action.run(kind + ':' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `${t.enviada} ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id={'liberacao-' + id + market}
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
      {evidence.fields(id + market)}
    </ProposeFrame>
  );
}

function MarketPanel({ kind, overview, reload }: PanelProps & { kind: Kind; overview: ActivationOverview }) {
  const { t, id } = KINDS[kind];
  const markets = liveOf<(LivePositionState & Partial<ProximityState>)[]>(overview, kind) ?? [];
  return (
    <div className="space-y-6">
      {markets.length === 0 && <p className="text-sm text-gray-700">{t.semDado}</p>}
      {markets.map((m) => (
        <section key={m.market} aria-label={t.praca(m.market)} className="space-y-3">
          <h3 className="text-lg font-semibold text-gray-900">{t.praca(m.market)}</h3>
          <p className="text-sm text-gray-700">{m.enabled ? (m.valid_until ? t.ligadoAte(whenSP(m.valid_until)) : t.ligadoSemData) : t.desligado}</p>
          <p className="text-sm text-gray-700">{typeof t.regra === 'string' ? t.regra : t.regra(m.offer_seconds ?? 0, m.max_candidates ?? 0, m.radius_m ?? 0)}</p>
          {m.enabled && <DisableForm id={id + 'desligar-' + m.market} domain={kind} target={{ market: m.market }} what={t.oque} reload={reload} />}
          {m.location ? <ProposeProximity kind={kind} market={m.market} reload={reload} /> : <p className="text-sm text-gray-700">{t.semPosicao}</p>}
        </section>
      ))}
    </div>
  );
}

export default function ProximityPanel(props: PanelProps & { overview: ActivationOverview }) {
  return <MarketPanel kind="proximity" {...props} />;
}
export function LivePositionPanel(props: PanelProps & { overview: ActivationOverview }) {
  return <MarketPanel kind="live_position" {...props} />;
}
