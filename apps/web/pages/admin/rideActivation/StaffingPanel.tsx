import { useState } from 'react';
import { dangerButton, inputClass } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { toInstant, useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationDomain, type ActivationOverview, type StateRecord } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { useEvidence } from './useEvidence';
import { ProposeFrame, TextInput, type PanelProps } from './ui';

// Lead and backup of the support shift (private.ride_coverage with its private.ride_support_channels
// row). Every coverage row is live: a new or revised one is a proposal; "Encerrar" ends it at once,
// now or at an earlier instant. The channel is listed for support only while both are active admins.

export interface StaffingState {
  id: string;
  pilot: string;
  from: string | null;
  until: string | null;
  lead_id: string;
  lead_name: string | null;
  backup_id: string;
  backup_name: string | null;
  channel: 'email' | 'phone' | null;
  address: string | null;
  team: string | null;
  verified_ref: string | null;
  staffed: boolean;
}
interface StaffingLive {
  coverage: StaffingState[];
  admins: { id: string; name: string | null }[];
  pilots: { id: string; from: string | null; until: string | null; frozen: boolean }[];
}

const CHANNELS: Record<string, string> = { email: 'E-mail', phone: 'Telefone' };
const ahead = (iso: string | null) => !iso || Date.parse(iso) > Date.now();

/** "Encerrar": one administrator, at once; an optional earlier instant shortens instead of ending now. */
export function ShortenForm({ id, domain, target, what, reload }: { id: string; domain: ActivationDomain; target: StateRecord; what: string; reload: () => void }) {
  const action = useModeAction(reload);
  const [at, setAt] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    const text = reason.trim();
    const until = at ? toInstant(at) : null;
    if (!text) return setProblem('Informe o motivo do encerramento.');
    if (at && !until) return setProblem('Informe um horário válido, ou deixe em branco para encerrar agora.');
    setProblem('');
    const body = until ? { ...target, until } : target;
    void action.run('stop:' + domain + JSON.stringify(body) + text, async (key) => {
      const stop = await rideActivation.disable(domain, body, text, key);
      setReason('');
      setAt('');
      if (stop.changed === false) return `Nada mudou: ${what} já termina antes disso.`;
      return stop.after ? `Encerramento registrado: ${what} termina em ${whenSP(String(stop.after.until))}.` : `Encerramento registrado: ${what} foi retirado.`;
    });
  }
  return (
    <form
      aria-label={'Encerrar ' + what}
      className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <TextInput id={id + '-motivo'} label={'Motivo para encerrar ' + what} value={reason} onChange={setReason} max={300} required={false} />
      <TextInput id={id + '-quando'} label="Encerrar em (opcional)" type="datetime-local" value={at} onChange={setAt} required={false} hint="Em branco, encerra agora. Nunca prolonga." />
      <button type="submit" className={dangerButton} disabled={action.busy} aria-busy={action.busy}>
        Encerrar
      </button>
      <div className="sm:col-span-3">
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        {action.message}
      </div>
    </form>
  );
}

function Select({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <Field id={id} label={label}>
      <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ProposeStaffing({ live, reload }: PanelProps & { live: StaffingLive }) {
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [fresh, setFresh] = useState(() => crypto.randomUUID());
  const [row, setRow] = useState('');
  const [pilot, setPilot] = useState('');
  const [from, setFrom] = useState('');
  const [lead, setLead] = useState('');
  const [backup, setBackup] = useState('');
  const [channel, setChannel] = useState('email');
  const [address, setAddress] = useState('');
  const [team, setTeam] = useState('');
  const [problem, setProblem] = useState('');
  const admins: [string, string][] = live.admins.map((a) => [a.id, a.name ?? 'Administrador sem nome']);
  function submit() {
    const start = toInstant(from);
    if (!pilot || !start) return setProblem('Escolha o piloto e o início da escala.');
    if (!lead || !backup || lead === backup) return setProblem('Escolha titular e suplente: duas pessoas diferentes.');
    if (!address.trim() || team.trim().length < 2) return setProblem('Informe o endereço do canal e a equipe.');
    if (evidence.problem) return setProblem(evidence.problem);
    if (evidence.ref.length < 4) return setProblem('A referência do teste do canal tem ao menos 4 caracteres.');
    setProblem('');
    const id = row || fresh;
    const input = {
      domain: 'staffing',
      target: { id },
      payload: { pilot, from: start, lead_id: lead, backup_id: backup, channel, address: address.trim(), team: team.trim() },
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('staffing:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      if (!row) setFresh(crypto.randomUUID());
      return `Proposta de escala enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <ProposeFrame
      id="liberacao-plantao"
      title="Propor escala de plantão"
      intro="Titular e suplente são dois administradores ativos diferentes. A referência da evidência é a do teste do canal, e a validade é o fim da escala. Sem os dois ativos, o canal sai do plantão."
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
      <Select id="plantao-escala" label="Escala" value={row} onChange={setRow} options={live.coverage.map((c) => [c.id, `Revisar: ${c.team ?? 'sem canal'} · ${whenSP(c.from)}`])} />
      <Select
        id="plantao-piloto"
        label="Piloto"
        value={pilot}
        onChange={setPilot}
        options={live.pilots.filter((p) => !p.frozen && ahead(p.until)).map((p) => [p.id, `${whenSP(p.from)} a ${whenSP(p.until)}`])}
      />
      <TextInput id="plantao-inicio" label="Início (horário de São Paulo)" type="datetime-local" value={from} onChange={setFrom} />
      <Select id="plantao-titular" label="Titular" value={lead} onChange={setLead} options={admins} />
      <Select id="plantao-suplente" label="Suplente" value={backup} onChange={setBackup} options={admins} />
      <Select id="plantao-canal" label="Canal" value={channel} onChange={setChannel} options={Object.entries(CHANNELS)} />
      <TextInput id="plantao-endereco" label={channel === 'phone' ? 'Telefone da equipe (+55…)' : 'E-mail da equipe'} value={address} onChange={setAddress} max={254} hint="Contato de trabalho da equipe, nunca o pessoal." />
      <TextInput id="plantao-equipe" label="Equipe" value={team} onChange={setTeam} max={80} />
      {evidence.fields('plantao')}
    </ProposeFrame>
  );
}

export default function StaffingPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const live = liveOf<StaffingLive>(overview, 'staffing') ?? { coverage: [], admins: [], pilots: [] };
  return (
    <div className="space-y-5">
      <section aria-labelledby="liberacao-escalas" className="space-y-3">
        <h3 id="liberacao-escalas" className="text-lg font-semibold text-gray-900">
          Escalas de plantão
        </h3>
        {live.coverage.length === 0 && <p className="text-sm text-gray-700">Nenhuma escala gravada: sem plantão, nenhuma corrida real é aceita.</p>}
        {live.coverage.map((c) => (
          <div key={c.id} className="space-y-2 rounded-xl border border-gray-200 p-4">
            <h4 className="font-semibold text-gray-900">
              {c.team ?? 'Escala sem canal'} · {c.staffed ? 'no plantão' : 'fora do plantão'}
            </h4>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-gray-600">Período</dt>
              <dd>
                {whenSP(c.from)} a {whenSP(c.until)}
              </dd>
              <dt className="text-gray-600">Titular</dt>
              <dd>{c.lead_name ?? '—'}</dd>
              <dt className="text-gray-600">Suplente</dt>
              <dd>{c.backup_name ?? '—'}</dd>
              <dt className="text-gray-600">Canal</dt>
              <dd>{c.channel ? `${CHANNELS[c.channel]} · ${c.address}` : '—'}</dd>
              <dt className="text-gray-600">Teste do canal</dt>
              <dd>{c.verified_ref ?? '—'}</dd>
            </dl>
            {ahead(c.until) && <ShortenForm id={'plantao-encerrar-' + c.id} domain="staffing" target={{ id: c.id }} what="a escala" reload={reload} />}
          </div>
        ))}
      </section>
      {overview.active_admins < 2 ? (
        <p className="text-sm font-semibold text-amber-900">A escala exige dois administradores ativos.</p>
      ) : (
        <ProposeStaffing live={live} reload={reload} />
      )}
    </div>
  );
}
