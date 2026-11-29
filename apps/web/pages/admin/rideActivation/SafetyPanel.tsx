import { useState } from 'react';
import { inputClass, secondaryButton } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { toInstant, useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { useEvidence } from './useEvidence';
import { ProposeFrame, TextInput, type PanelProps } from './ui';
import { ShortenForm } from './StaffingPanel';

// Insurance of each direction of the corridor (private.ride_safety_policies). A live policy is a
// proposal whose evidence reference becomes the approval reference and whose validity ends the
// period; "Encerrar" ends or shortens it at once. Rehearsal rows are saved by one administrator.

export interface SafetyState {
  origin: string;
  destination: string;
  from: string;
  until: string;
  insurer: string;
  coverage: string;
  exclusions: string;
  territory: string;
  claim_channel: string;
  approval_ref: string;
  reply_minutes: number;
  emergency_number: string | null;
}
interface SafetyLive {
  policies: SafetyState[];
  simulation: SafetyState[];
  areas: string[];
}
type Target = { origin: string; destination: string; from: string };
type Payload = Omit<SafetyState, 'origin' | 'destination' | 'from' | 'until' | 'approval_ref'>;

const keyOf = (p: SafetyState) => `${p.origin}>${p.destination}@${p.from}`;
const ahead = (iso: string) => Date.parse(iso) > Date.now();

function Policy({ p }: { p: SafetyState }) {
  const rows: [string, string][] = [
    ['Período', `${whenSP(p.from)} a ${whenSP(p.until)}`],
    ['Seguradora', p.insurer],
    ['Coberturas', p.coverage],
    ['Exclusões', p.exclusions],
    ['Território', p.territory],
    ['Canal de sinistro', p.claim_channel],
    ['Referência da aprovação', p.approval_ref],
    ['Prazo de resposta', `${p.reply_minutes} min`],
    ['Número de emergência', p.emergency_number ?? '—'],
  ];
  return (
    <div>
      <h4 className="font-semibold text-gray-900">
        {p.origin} → {p.destination}
      </h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-600">{k}</dt>
            <dd className="whitespace-pre-line text-gray-900">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Area({ id, label, value, onChange, areas }: { id: string; label: string; value: string; onChange: (v: string) => void; areas: string[] }) {
  if (areas.length === 0) return <TextInput id={id} label={label} value={value} onChange={onChange} max={120} />;
  return (
    <Field id={id} label={label}>
      <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione</option>
        {areas.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Long({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field id={id} label={label} className="sm:col-span-2">
      <textarea id={id} className={inputClass} rows={3} maxLength={1200} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** The policy fields shared by the live proposal and the rehearsal save. */
function usePolicy(prefix: string, areas: string[]) {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [from, setFrom] = useState('');
  const [insurer, setInsurer] = useState('');
  const [coverage, setCoverage] = useState('');
  const [exclusions, setExclusions] = useState('');
  const [territory, setTerritory] = useState('');
  const [claim, setClaim] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [dial, setDial] = useState('');
  const start = toInstant(from);
  const reply = Number(minutes);
  const problem =
    !origin.trim() || !destination.trim() || !start
      ? 'Escolha origem, destino e o início do período.'
      : ![insurer, coverage, exclusions, territory, claim].every((v) => v.trim())
        ? 'Informe seguradora, coberturas, exclusões, território e canal de sinistro.'
        : !Number.isInteger(reply) || reply < 1 || reply > 1440
          ? 'O prazo de resposta vai de 1 a 1440 minutos.'
          : dial.trim() && !/^[0-9]{2,15}$/.test(dial.trim())
            ? 'O número de emergência tem só dígitos.'
            : '';
  return {
    problem,
    target: { origin: origin.trim(), destination: destination.trim(), from: start ?? '' } as Target,
    payload: {
      insurer: insurer.trim(),
      coverage: coverage.trim(),
      exclusions: exclusions.trim(),
      territory: territory.trim(),
      claim_channel: claim.trim(),
      reply_minutes: reply,
      emergency_number: dial.trim() || null,
    } as Payload,
    fields: (
      <>
        <Area id={prefix + '-origem'} label="Origem" value={origin} onChange={setOrigin} areas={areas} />
        <Area id={prefix + '-destino'} label="Destino" value={destination} onChange={setDestination} areas={areas} />
        <TextInput id={prefix + '-inicio'} label="Início do período (horário de São Paulo)" type="datetime-local" value={from} onChange={setFrom} />
        <TextInput id={prefix + '-seguradora'} label="Seguradora" value={insurer} onChange={setInsurer} />
        <Long id={prefix + '-coberturas'} label="Coberturas e limites" value={coverage} onChange={setCoverage} />
        <Long id={prefix + '-exclusoes'} label="Exclusões" value={exclusions} onChange={setExclusions} />
        <TextInput id={prefix + '-territorio'} label="Território" value={territory} onChange={setTerritory} max={300} />
        <TextInput id={prefix + '-sinistro'} label="Canal de sinistro" value={claim} onChange={setClaim} max={200} />
        <TextInput id={prefix + '-prazo'} label="Prazo de resposta (minutos)" value={minutes} onChange={setMinutes} max={4} />
        <TextInput id={prefix + '-emergencia'} label="Número de emergência (opcional)" value={dial} onChange={setDial} max={15} required={false} hint="Em branco, o aplicativo indica 190." />
      </>
    ),
  };
}

function ProposeSafety({ areas, reload }: PanelProps & { areas: string[] }) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const policy = usePolicy('seguro', areas);
  const [problem, setProblem] = useState('');
  function submit() {
    if (policy.problem || evidence.problem) return setProblem(policy.problem || evidence.problem);
    setProblem('');
    const input = { domain: 'safety', target: policy.target, payload: policy.payload, evidenceRef: evidence.ref, validUntil: evidence.instant! };
    void action.run('safety:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta de apólice ${policy.target.origin} → ${policy.target.destination} enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-seguro"
      title="Propor apólice do corredor"
      intro="Uma apólice por sentido do corredor, com as duas áreas já registradas. A referência da evidência vira a referência da aprovação, e a validade encerra o período. Os valores vêm da seguradora; o Jurídico confere."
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
      {policy.fields}
      {evidence.fields('seguro')}
    </ProposeFrame>
  );
}

function Rehearsal({ live, reload }: PanelProps & { live: SafetyLive }) {
  const action = useModeAction(reload);
  const policy = usePolicy('ensaio-seguro', live.areas);
  const [ref, setRef] = useState('ficticio-o17-seguro');
  const [until, setUntil] = useState('');
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false);
  function submit() {
    const end = toInstant(until);
    if (policy.problem) return setProblem(policy.problem);
    if (!ref.trim() || !end) return setProblem('Informe a referência fictícia e o fim do período.');
    setProblem('');
    const body = { target: policy.target, payload: policy.payload, ref: ref.trim(), end };
    void action.run('safety-sim:' + JSON.stringify(body), async (key) => {
      await rideActivation.saveSafetyRehearsal<SafetyState>(body.target, body.payload, body.ref, body.end, key);
      return 'Apólice de ensaio gravada.';
    });
  }
  return (
    <section aria-labelledby="liberacao-seguro-ensaio" className="space-y-3">
      <h3 id="liberacao-seguro-ensaio" className="text-lg font-semibold text-gray-900">
        Apólices de ensaio
      </h3>
      <p className="text-sm text-gray-700">Dados fictícios. Um administrador grava, sem aprovação, e nada vale no ambiente real.</p>
      {live.simulation.length === 0 && <p className="text-sm text-gray-700">Nenhuma apólice de ensaio.</p>}
      {live.simulation.map((p) => (
        <div key={keyOf(p)} className="rounded-xl border border-gray-200 p-4">
          <Policy p={p} />
        </div>
      ))}
      <button type="button" className={secondaryButton} aria-pressed={open} onClick={() => setOpen(!open)}>
        Gravar apólice de ensaio
      </button>
      {open && (
        <form
          aria-label="Gravar apólice de ensaio"
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {policy.fields}
            <TextInput id="ensaio-seguro-ref" label="Referência fictícia" value={ref} onChange={setRef} />
            <TextInput id="ensaio-seguro-fim" label="Fim do período (horário de São Paulo)" type="datetime-local" value={until} onChange={setUntil} />
          </div>
          <button type="submit" className={secondaryButton} disabled={action.busy} aria-busy={action.busy}>
            Gravar ensaio
          </button>
          {problem && (
            <p role="alert" className="text-sm text-red-700">
              {problem}
            </p>
          )}
          {action.message}
        </form>
      )}
    </section>
  );
}

export default function SafetyPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const live = liveOf<SafetyLive>(overview, 'safety') ?? { policies: [], simulation: [], areas: [] };
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-apolices" className="space-y-3">
        <h3 id="liberacao-apolices" className="text-lg font-semibold text-gray-900">
          Apólices no ambiente real
        </h3>
        {live.policies.length === 0 && <p className="text-sm text-gray-700">Nenhuma apólice real gravada.</p>}
        {live.policies.map((p) => (
          <div key={keyOf(p)} className="space-y-2 rounded-xl border border-gray-200 p-4">
            <Policy p={p} />
            {ahead(p.until) && (
              <ShortenForm
                id={'seguro-encerrar-' + keyOf(p).replace(/[^a-z0-9]/gi, '')}
                domain="safety"
                target={{ origin: p.origin, destination: p.destination, from: p.from }}
                what="a apólice"
                reload={reload}
              />
            )}
          </div>
        ))}
      </section>
      {live.areas.length === 0 ? (
        <p className="text-sm text-gray-700">Registre as áreas do corredor antes de propor a apólice.</p>
      ) : (
        <ProposeSafety areas={live.areas} reload={reload} />
      )}
      <Rehearsal live={live} reload={reload} />
    </div>
  );
}
