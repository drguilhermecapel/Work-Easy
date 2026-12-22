import { useState } from 'react';
import { useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview } from '../../../services/rideActivation';
import { sinais as t } from '../../../copy/admin/sinais';
import type { RideSignal } from '../../../services/admin';
import { PROPOSAL_NOTE } from './format';
import { DisableForm, ProposeFrame, type PanelProps } from './ui';
import { useEvidence } from './useEvidence';

// "Sinais da corrida" (plan FD-12, 20261222140001): the driver's position and the notice on the driver's device.
// They used to change only with SQL; now they follow the same four eyes, evidence and validity as the rest.

function ProposeSignal({ signal, reload }: PanelProps & { signal: RideSignal['signal'] }) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [problem, setProblem] = useState('');
  const name = t.nomes[signal];
  function submit() {
    setProblem(evidence.problem);
    if (evidence.problem) return;
    const input = { domain: 'signal', target: { signal }, payload: {}, evidenceRef: evidence.ref, validUntil: evidence.instant! };
    void action.run('signal:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `${t.enviada(name)} ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id={'liberacao-sinal-' + signal}
      title={t.propor(name)}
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
      {evidence.fields('sinal-' + signal)}
    </ProposeFrame>
  );
}

export default function SignalsPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const signals = liveOf<RideSignal[]>(overview, 'signal') ?? [];
  return (
    <div className="space-y-6">
      {signals.length === 0 && <p className="text-sm text-gray-700">{t.semDado}</p>}
      {signals.map((s) => (
        <section key={s.signal} aria-label={t.nomes[s.signal]} className="space-y-3">
          <h3 className="text-lg font-semibold text-gray-900">{t.nomes[s.signal]}</h3>
          <p className="text-sm text-gray-700">
            {s.enabled ? (s.valid_until ? t.ligadoAte(whenSP(s.valid_until)) : t.ligadoSemData) : t.desligado}
          </p>
          {s.enabled && (
            <DisableForm id={'sinal-desligar-' + s.signal} domain="signal" target={{ signal: s.signal }} what={t.nomes[s.signal].toLowerCase()} reload={reload} />
          )}
          <ProposeSignal signal={s.signal} reload={reload} />
        </section>
      ))}
    </div>
  );
}
