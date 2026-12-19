import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { formatCents } from '../../lib/money';
import { attendanceAction, type AttendanceShift } from '../../services/teamAttendance';
import OccupationOptions from '../catalog/OccupationOptions';
import ErrorAlert from '../ErrorAlert';
import { dayKey, formatMoment } from '../cuidado/format';
import { BOOKING_STATUS_LABELS } from '../pro/labels';
import ConfirmDialog from '../ui/ConfirmDialog';
import Field from '../ui/Field';
import { cardClass, inputClass, linkClass, primaryButton, secondaryButton } from '../ui/classes';
import { formatShift, occupationLabel } from './agenda';
import {
  attendanceStatus, elapsedMinutes, exportAttendance, hours, useAttendance, useAttendanceAction, workedMinutes,
  type AttendanceProps,
} from './attendance';

function Totals({ shifts }: { shifts: AttendanceShift[] }) {
  const sum = (value: (s: AttendanceShift) => number) => shifts.reduce((total, shift) => total + value(shift), 0);
  const total = sum(s => s.closed_at ? s.rate_cents : 0);
  const fee = sum(s => s.closed_at ? s.fee_cents : 0);
  const metrics = [
    ['Horas previstas', hours(sum(s => elapsedMinutes(s.starts_at, s.ends_at)))],
    ['Horas validadas', hours(sum(s => s.validated_at ? workedMinutes(s) : 0))],
    ['Valor previsto', formatCents(sum(s => s.rate_cents))],
    ['Valor fechado', formatCents(total)],
    ['Comissão', formatCents(fee)],
    ['Repasse previsto no fechamento', formatCents(total - fee)],
  ];
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {metrics.map(([label, value]) => <div key={label} className="rounded-xl border border-gray-100 bg-white px-3 py-3">
        <dt className="text-sm text-gray-600">{label}</dt>
        <dd className="font-bold text-base sm:text-lg text-gray-900 break-words">{value}</dd>
      </div>)}
    </dl>
  );
}

function Finalize({ shift: s, refresh }: { shift: AttendanceShift; refresh: () => void }) {
  const { run, busy, error } = useAttendanceAction(refresh);
  const [open, setOpen] = useState(false);
  const absent = s.status === 'no_show';
  return (
    <article className={cardClass + ' space-y-2 text-sm text-gray-700'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-base text-gray-900">{s.manager ? s.provider_name : s.team_name} · {occupationLabel(s.occupation_slug)}</h3>
        <span className="rounded-full bg-gray-100 font-semibold px-3 py-1">{attendanceStatus(s)}</span>
      </div>
      <p>{s.manager && s.team_name + ' · '}{s.unit} · {s.sector} · {s.intermediated ? 'Work Easy' : 'Escala interna'}</p>
      <p>{formatShift(s)} · {hours(elapsedMinutes(s.starts_at, s.ends_at))} previstas</p>
      {s.marks.length === 2 && <p>Registro de {formatMoment(s.marks[0].worked_at)} até {formatMoment(s.marks[1].worked_at)} · {hours(workedMinutes(s))}</p>}
      {absent ? <p>Sem cobrança por ausência.</p> : <>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div><dt>Valor do plantão</dt><dd className="font-semibold">{formatCents(s.rate_cents)}</dd></div>
          <div><dt>Comissão{s.fee_cents ? ' de 10%' : ''}</dt><dd className="font-semibold">{formatCents(s.fee_cents)}</dd></div>
          <div><dt>Repasse previsto</dt><dd className="font-semibold">{formatCents(s.rate_cents - s.fee_cents)}</dd></div>
        </dl>
        {s.manager && s.validated_at && !s.closed_at && <button type="button" disabled={busy} className={primaryButton} onClick={() => setOpen(true)}>Fechar plantão</button>}
        {s.closed_at && <p>Fechado em {formatMoment(s.closed_at)}.</p>}
        {s.booking_id ? <Link className={linkClass} to={'/atendimentos/' + s.booking_id}>
          {s.booking_status === 'accepted' && s.manager ? 'Acessar pagamento' : 'Ver atendimento'}
          {s.booking_status && ' · ' + BOOKING_STATUS_LABELS[s.booking_status]}
        </Link> : !s.intermediated && <p>Pagamento combinado fora do Work Easy.</p>}
        <div><Link className={linkClass} to={'?aba=ponto&turno=' + s.id}>Conferir ponto</Link></div>
      </>}
      <ConfirmDialog open={open} title="Fechar este plantão?" confirmLabel="Confirmar fechamento" busy={busy}
        onCancel={() => setOpen(false)} onConfirm={() => {
          setOpen(false);
          void run(() => attendanceAction('close', s.id), 'Fechamento registrado.');
        }}>
        Valor fixo de {formatCents(s.rate_cents)} para o plantão de {s.provider_name}.
        {s.intermediated ? ' Será criado um atendimento para pagamento. O pagamento exige uma etapa separada.' : ' A escala interna não gera cobrança no aplicativo.'}
      </ConfirmDialog>
      <ErrorAlert error={error} />
    </article>
  );
}

export default function Fechamento(props: AttendanceProps) {
  const { data, error, loading, shifts, active, clearActive, changed } = useAttendance(props);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [provider, setProvider] = useState('');
  const [occupation, setOccupation] = useState('');
  const [type, setType] = useState('');
  const filtered = shifts.filter(s => {
    const date = dayKey(new Date(s.starts_at));
    return (!from || date >= from) && (!to || date <= to)
      && (!provider || s.provider_id === provider) && (!occupation || s.occupation_slug === occupation)
      && (!type || s.intermediated === (type === 'app'));
  });
  const providers = new Map(shifts.map(s => [s.provider_id, s.provider_name]));
  const occupations = Array.from(new Set(shifts.map(s => s.occupation_slug)));
  return (
    <section aria-label="Relatório e fechamento de plantões" className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-lg font-bold text-gray-900">Fechamento de horas e valores</h2>
        <div className="flex flex-wrap gap-2">
          {active && <button type="button" className={secondaryButton} onClick={clearActive}>Todos os plantões</button>}
          {loading && <span role="status">Atualizando relatório…</span>}
          <button type="button" className={primaryButton} disabled={!filtered.length || loading} onClick={() => exportAttendance(filtered)}>
            <Download size={16}/>Exportar CSV
          </button>
        </div>
      </div>
      <ErrorAlert error={error} />
      {data && <>
        {!active && <div className={cardClass + ' grid gap-3 sm:grid-cols-2 lg:grid-cols-3'}>
          <Field label="A partir de" id="fechamento-de" className="min-w-0">
            <input id="fechamento-de" className={inputClass + ' min-w-0'} type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)}/>
          </Field>
          <Field label="Até" id="fechamento-ate" className="min-w-0">
            <input id="fechamento-ate" className={inputClass + ' min-w-0'} type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)}/>
          </Field>
          {props.manager && <Field label="Profissional" id="fechamento-pessoa">
            <select id="fechamento-pessoa" className={inputClass} value={provider} onChange={event => setProvider(event.target.value)}>
              <option value="">Todos os profissionais</option>
              {[...providers].map(([id,name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </Field>}
          <Field label="Serviço ou especialidade" id="fechamento-servico">
            <select id="fechamento-servico" className={inputClass} value={occupation} onChange={event => setOccupation(event.target.value)}>
              <option value="">Todos os serviços</option>
              <OccupationOptions occupations={occupations} />
            </select>
          </Field>
          <Field label="Contratação" id="fechamento-tipo">
            <select id="fechamento-tipo" className={inputClass} value={type} onChange={event => setType(event.target.value)}>
              <option value="">Todas</option><option value="app">Pelo Work Easy</option><option value="own">Escala interna</option>
            </select>
          </Field>
        </div>}
        {filtered.length > 0 ? <>
          <Totals shifts={filtered}/>
          <p className="text-gray-600 text-sm">O valor é fixo por plantão. O fechamento registra os valores acordados. Confira o pagamento no atendimento correspondente.</p>
          {filtered.map(s => <Finalize key={s.id} shift={s} refresh={changed}/>)}
        </> : <p className={cardClass}>Nenhum plantão corresponde à seleção.</p>}
      </>}
    </section>
  );
}
