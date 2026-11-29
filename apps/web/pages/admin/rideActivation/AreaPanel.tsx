import { useState } from 'react';
import { useModeAction } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview, type AreaState } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { useEvidence } from './useEvidence';
import { DisableForm, ProposeFrame, TextInput, StateList, Toggle, type PanelProps, type StopPart } from './ui';

const AREA_PARTS: StopPart[] = [
  ['', 'Tudo (cotação, despacho e cobrança)'],
  ['dispatch', 'Só o despacho'],
  ['monetization', 'Só a cobrança'],
];

// Areas of the corridor (private.ride_area_authorizations): the live rows, a proposal for one
// area with its legal, privacy and operation references, and the immediate "Desligar".

function ProposeArea({ reload }: PanelProps) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [area, setArea] = useState('');
  const [legal, setLegal] = useState('');
  const [privacy, setPrivacy] = useState('');
  const [ops, setOps] = useState('');
  const [quote, setQuote] = useState(false);
  const [dispatch, setDispatch] = useState(false);
  const [money, setMoney] = useState(false);
  const [problem, setProblem] = useState('');
  function submit() {
    if (!area.trim() || !legal.trim() || !privacy.trim() || !ops.trim()) return setProblem('Informe a área e as três referências.');
    if ((dispatch || money) && !quote) return setProblem('Despacho e cobrança só ligam com a cotação ligada.');
    if (evidence.problem) return setProblem(evidence.problem);
    setProblem('');
    const input = {
      domain: 'area',
      target: { area: area.trim() },
      payload: {
        legal_ref: legal.trim(),
        privacy_ref: privacy.trim(),
        ops_ref: ops.trim(),
        quote_enabled: quote,
        dispatch_enabled: dispatch,
        monetization_enabled: money,
      },
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('area:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta para a área ${input.target.area} enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-area"
      title="Propor área do corredor"
      intro="Uma linha por área, com o parecer jurídico, a conferência de privacidade e a de operação. As chaves da área só valem até a validade."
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
      <TextInput id="area-nome" label="Área" value={area} onChange={setArea} max={120} />
      <TextInput id="area-juridico" label="Referência jurídica" value={legal} onChange={setLegal} />
      <TextInput id="area-privacidade" label="Referência de privacidade" value={privacy} onChange={setPrivacy} />
      <TextInput id="area-operacao" label="Referência da operação" value={ops} onChange={setOps} />
      {evidence.fields('area')}
      <div className="flex flex-wrap gap-2 sm:col-span-2" role="group" aria-label="Chaves da área">
        <Toggle label="Cotação" on={quote} onChange={setQuote} />
        <Toggle label="Despacho" on={dispatch} onChange={setDispatch} />
        <Toggle label="Cobrança" on={money} onChange={setMoney} />
      </div>
    </ProposeFrame>
  );
}

export default function AreaPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const areas = liveOf<AreaState[]>(overview, 'area') ?? [];
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-areas" className="space-y-3">
        <h3 id="liberacao-areas" className="text-lg font-semibold text-gray-900">
          Áreas no ambiente real
        </h3>
        {areas.length === 0 && <p className="text-sm text-gray-700">Nenhuma área registrada no ambiente real.</p>}
        {areas.map((a) => (
          <div key={a.area} className="space-y-2 rounded-xl border border-gray-200 p-4">
            <StateList title={a.area} state={a} />
            {(a.quote_enabled || a.dispatch_enabled || a.monetization_enabled) && (
              <DisableForm id={'area-desligar-' + a.area} domain="area" target={{ area: a.area }} what={'a área ' + a.area} reload={reload} parts={AREA_PARTS} shorten />
            )}
          </div>
        ))}
      </section>
      <ProposeArea reload={reload} />
    </div>
  );
}
