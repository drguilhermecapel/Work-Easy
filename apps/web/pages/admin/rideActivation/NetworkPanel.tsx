import { useState } from 'react';
import { useModeAction } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview, type NetworkState, type Readiness } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { useEvidence } from './useEvidence';
import { DisableForm, ProposeFrame, StateList, Toggle, type PanelProps, type StopPart } from './ui';

// The live switches of the network (private.ride_network). They go on in order, and each one
// needs what it runs on; the server checks it again when the proposal is approved.

const NEEDS: [keyof Readiness, string][] = [
  ['area_quote', 'Área real com cotação e validade em dia'],
  ['area_dispatch', 'Área real com despacho'],
  ['area_monetization', 'Área real com cobrança'],
  ['modality_car', 'Carro econômico autorizado na praça'],
  ['finance_release', 'Liberação financeira ligada e em dia'],
  ['safety_policy', 'Apólice real em vigor nos dois sentidos entre áreas com cotação'],
];
// A switch turns off with the ones that run on it; the earlier ones stay on.
const NETWORK_PARTS: StopPart[] = [
  ['', 'Tudo (módulo, cotação, despacho e cobrança)'],
  ['quote', 'Cotação, despacho e cobrança'],
  ['dispatch', 'Despacho e cobrança'],
  ['monetization', 'Só a cobrança'],
];

function ProposeNetwork({ reload }: PanelProps) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [mod, setMod] = useState(false);
  const [quote, setQuote] = useState(false);
  const [dispatch, setDispatch] = useState(false);
  const [money, setMoney] = useState(false);
  const [problem, setProblem] = useState('');
  function submit() {
    if ((quote && !mod) || (dispatch && !quote) || (money && !dispatch))
      return setProblem('As chaves ligam em ordem: módulo, cotação, despacho e cobrança.');
    if (evidence.problem) return setProblem(evidence.problem);
    setProblem('');
    const input = {
      domain: 'network',
      target: {},
      payload: { module_enabled: mod, quote_enabled: quote, dispatch_enabled: dispatch, monetization_enabled: money },
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('network:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta para as chaves da rede enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-rede"
      title="Propor chaves da rede"
      intro="A evidência é o ato de liberação do turno assinado. A proposta diz como cada chave fica depois da aprovação."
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
      {evidence.fields('rede')}
      <div className="flex flex-wrap gap-2 sm:col-span-2" role="group" aria-label="Chaves da rede">
        <Toggle label="Módulo" on={mod} onChange={setMod} />
        <Toggle label="Cotação" on={quote} onChange={setQuote} />
        <Toggle label="Despacho" on={dispatch} onChange={setDispatch} />
        <Toggle label="Cobrança" on={money} onChange={setMoney} />
      </div>
    </ProposeFrame>
  );
}

export default function NetworkPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const network = liveOf<NetworkState>(overview, 'network');
  const on = !!network && (network.module_enabled || network.quote_enabled || network.dispatch_enabled || network.monetization_enabled);
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-chaves" className="space-y-3">
        <h3 id="liberacao-chaves" className="text-lg font-semibold text-gray-900">
          Chaves da rede no ambiente real
        </h3>
        {network && <StateList title="Situação atual" state={network} />}
        <h4 className="font-semibold text-gray-900">Pré-requisitos</h4>
        <ul className="space-y-1 text-sm">
          {NEEDS.map(([k, text]) => (
            <li key={k}>
              {text}: {overview.readiness[k] ? 'atendido' : 'pendente'}
            </li>
          ))}
        </ul>
        <p className="text-sm text-gray-700">
          As chaves valem só até a validade do ato: depois dela, contam como desligadas. Com a rede liberada por este console, cada viagem também
          precisa do carro econômico autorizado e, para o despacho, da apólice real em vigor no sentido da viagem.
        </p>
        {on && <DisableForm id="rede-desligar" domain="network" target={{}} what="a rede" reload={reload} parts={NETWORK_PARTS} shorten />}
      </section>
      <ProposeNetwork reload={reload} />
    </div>
  );
}
