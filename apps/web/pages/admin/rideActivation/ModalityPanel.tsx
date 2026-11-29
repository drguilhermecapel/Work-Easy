import { useState } from 'react';
import { inputClass } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { useModeAction } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview, type ModalityState } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { useEvidence } from './useEvidence';
import { DisableForm, ProposeFrame, StateList, TextInput, Toggle, type PanelProps } from './ui';

// Modalities of the market (private.ride_market_modalities, live rows): authorization with its
// reference, validity, hours and roles; "Desligar" returns the row to the inventory at once.

const keyOf = (m: ModalityState) => m.market + '/' + m.modality;

function ProposeModality({ modalities, reload }: PanelProps & { modalities: ModalityState[] }) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [chosen, setChosen] = useState('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [passenger, setPassenger] = useState(true);
  const [driver, setDriver] = useState(false);
  const [problem, setProblem] = useState('');
  const options = modalities.filter((m) => m.operational);
  function submit() {
    const m = options.find((x) => keyOf(x) === chosen);
    if (!m) return setProblem('Escolha a modalidade.');
    if (!!from !== !!until || (from && from === until)) return setProblem('Informe abertura e fechamento diferentes, ou deixe os dois em branco.');
    if (!passenger && !driver) return setProblem('Escolha quem usa a modalidade.');
    if (evidence.problem) return setProblem(evidence.problem);
    setProblem('');
    const input = {
      domain: 'modality',
      target: { market: m.market, modality: m.modality },
      payload: {
        open_from: from || null,
        open_until: until || null,
        roles: [...(driver ? ['driver'] : []), ...(passenger ? ['passenger'] : [])],
      },
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('modality:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta de autorização de ${m.label} enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-modalidade"
      title="Propor autorização de modalidade"
      intro="A referência da evidência vira a referência da autorização da modalidade na praça. Só modalidades com fluxo operacional são autorizadas."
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
      <Field id="modalidade-escolha" label="Modalidade">
        <select id="modalidade-escolha" className={inputClass} value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="">Selecione</option>
          {options.map((m) => (
            <option key={keyOf(m)} value={keyOf(m)}>
              {m.label} · {m.market}
            </option>
          ))}
        </select>
      </Field>
      {evidence.fields('modalidade')}
      <TextInput id="modalidade-abre" label="Abre às (opcional)" type="time" value={from} onChange={setFrom} required={false} />
      <TextInput id="modalidade-fecha" label="Fecha às (opcional)" type="time" value={until} onChange={setUntil} required={false} />
      <div className="flex flex-wrap gap-2 sm:col-span-2" role="group" aria-label="Quem usa a modalidade">
        <Toggle label="Passageiro" on={passenger} onChange={setPassenger} />
        <Toggle label="Motorista" on={driver} onChange={setDriver} />
      </div>
    </ProposeFrame>
  );
}

export default function ModalityPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const modalities = liveOf<ModalityState[]>(overview, 'modality') ?? [];
  const authorized = modalities.filter((m) => m.status !== 'inventory');
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-modalidades" className="space-y-3">
        <h3 id="liberacao-modalidades" className="text-lg font-semibold text-gray-900">
          Modalidades autorizadas no ambiente real
        </h3>
        {authorized.length === 0 && (
          <p className="text-sm text-gray-700">Nenhuma modalidade autorizada: todas seguem em inventário no ambiente real.</p>
        )}
        {authorized.map((m) => (
          <div key={keyOf(m)} className="space-y-2 rounded-xl border border-gray-200 p-4">
            <StateList title={`${m.label} · ${m.market}`} state={m} />
            <DisableForm id={'modalidade-desligar-' + m.modality} domain="modality" target={{ market: m.market, modality: m.modality }} what={'a modalidade ' + m.label} reload={reload} shorten />
          </div>
        ))}
      </section>
      <ProposeModality modalities={modalities} reload={reload} />
    </div>
  );
}
