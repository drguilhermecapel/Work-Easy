import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock3, MapPin, QrCode } from 'lucide-react';
import { AppError } from '../../lib/errors';
import { saoPauloDateTime } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import {
  attendanceAction, clockByLocation, downloadProof, prepareProof,
  type AttendanceShift, type ClockKind,
} from '../../services/teamAttendance';
import ErrorAlert from '../ErrorAlert';
import { dayKey, formatMoment, formatTime } from '../cuidado/format';
import ConfirmDialog from '../ui/ConfirmDialog';
import Field from '../ui/Field';
import { cardClass, dangerButton, inputClass, linkClass, primaryButton, secondaryButton } from '../ui/classes';
import { formatShift, occupationLabel } from './agenda';
import { attendanceStatus, useAttendance, useAttendanceAction, type AttendanceProps } from './attendance';

const methodLabels = { gps: 'GPS', qr: 'QR Code', manual: 'Justificativa' };
const kindLabel = (kind: ClockKind) => kind === 'in' ? 'entrada' : 'saída';
const nextMark = (shift: AttendanceShift) => shift.marks.length === 0 ? 'in' : 'out';
const QR_PREFIX = 'workeasy:ponto:';

function RotatingCode({ id, kind }: { id: string; kind: ClockKind }) {
  const { loading, error, data, reload } = useAsync(async () => {
    const { code } = await attendanceAction<{ code: string }>('code', id, { kind });
    const qr = await import('./shiftQr');
    return qr.toDataURL(QR_PREFIX + code, { width: 220, margin: 3 });
  }, id + kind, { keepDataOnError: false });
  useEffect(() => {
    if (loading || error) return;
    const timer = setTimeout(reload, 45_000);
    return () => clearTimeout(timer);
  }, [loading, error, reload]);
  return (
    <div className="space-y-2">
      {loading ? <p>Gerando QR Code…</p> : data && <img src={data} alt={'QR Code de ' + kindLabel(kind)} width={220} height={220} />}
      <ErrorAlert error={error} />
      {!error && <p className="text-sm text-gray-600">Mostre o código no local do plantão. Ele muda a cada 45 segundos e vale para um único registro.</p>}
    </div>
  );
}

async function readCode(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const { default: decode } = await import('jsqr');
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) throw new AppError('invalid_input');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    const result = decode(data, width, height);
    if (!result?.data.startsWith(QR_PREFIX)) {
      throw new AppError('invalid_input', { message: 'Não reconheci o código. Enquadre o QR Code inteiro e tente de novo.' });
    }
    return result.data.slice(QR_PREFIX.length);
  } finally {
    bitmap.close();
  }
}

interface CardProps {
  shift: AttendanceShift;
  user: string;
  refresh: () => void;
}

function ClockForm({ shift, user, refresh }: CardProps) {
  const { run, busy, error } = useAttendanceAction(refresh);
  const [method, setMethod] = useState<'gps' | 'manual' | 'qr'>();
  const [proof, setProof] = useState<File>();
  const [reason, setReason] = useState('');
  const kind = nextMark(shift);
  const anchor = new Date(kind === 'in' ? shift.starts_at : shift.ends_at);
  const [time, setTime] = useState(dayKey(anchor) + 'T' + formatTime(anchor));
  const success = kind === 'in' ? 'Entrada registrada.' : 'Saída registrada e enviada para validação.';
  const id = shift.id + kind;
  const justify = async () => {
    const instant = saoPauloDateTime(time.slice(0, 10), time.slice(11));
    if (!instant || !reason.trim()) {
      throw new AppError('invalid_input', { message: 'Preencha o horário e a justificativa.' });
    }
    await attendanceAction('mark', shift.id, {
      kind, method: 'manual', reason, worked_at: instant.toISOString(), file: proof ? await prepareProof(proof) : undefined,
    });
  };
  return (
    <div className="space-y-3">
      <p className="font-medium text-gray-800">{kind === 'in' ? 'Registrar entrada' : 'Registrar saída'}</p>
      <p>Use o horário de Brasília. A tolerância é de duas horas antes e depois do horário previsto.</p>
      <div className="flex flex-wrap gap-2">
        {shift.radius_m !== null && <button type="button" disabled={busy} onClick={() => setMethod('gps')} aria-pressed={method === 'gps'}
          className={method === 'gps' ? primaryButton : secondaryButton}><MapPin size={16}/>GPS</button>}
        <button type="button" disabled={busy} onClick={() => setMethod('qr')} aria-pressed={method === 'qr'}
          className={method === 'qr' ? primaryButton : secondaryButton}><QrCode size={16}/>QR Code</button>
        <button type="button" disabled={busy} onClick={() => setMethod('manual')} aria-pressed={method === 'manual'}
          className={method === 'manual' ? primaryButton : secondaryButton}>Justificar horário</button>
      </div>
      {method === 'gps' && <>
        <p>Ao confirmar, você autoriza a verificação da sua localização no raio de {shift.radius_m} m da equipe.
          O registro guarda apenas o método. Você pode revogar o consentimento em Minha conta.</p>
        <button type="button" className={primaryButton} disabled={busy}
          onClick={() => run(() => clockByLocation(shift.id, kind, user), success)}>Autorizar e registrar {kindLabel(kind)}</button>
      </>}
      {method === 'qr' && <Field id={id + '-qr'} label="Fotografar QR Code"
        hint="Fotografe o código que o gestor está exibindo. Quando você confirmar a foto, o aparelho lerá o código e enviará o registro de ponto.">
        <input className={inputClass} type="file" accept="image/*" capture="environment" id={id + '-qr'} disabled={busy}
          onChange={event => {
            const image = event.target.files?.[0];
            event.target.value = '';
            if (image) void run(async () => attendanceAction('mark', shift.id, {
              kind, method: 'qr', code: await readCode(image),
            }), success);
          }} />
      </Field>}
      {method === 'manual' && <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        void run(justify, success);
      }}>
        <Field id={id + '-time'} label={'Horário real de ' + kindLabel(kind)}>
          <input type="datetime-local" className={inputClass} required id={id + '-time'} value={time} onChange={event => setTime(event.target.value)} />
        </Field>
        <Field id={id + '-reason'} label="Justificativa" hint="Não informe dados de saúde, pacientes ou documentos pessoais.">
          <textarea id={id + '-reason'} className={inputClass} maxLength={500} value={reason} required onChange={event => setReason(event.target.value)} />
        </Field>
        <Field id={id + '-proof'} label="Comprovante opcional" hint="Foto ou PDF de até 2 MB. Só você e o gestor poderão baixar o arquivo.">
          <input className={inputClass} id={id + '-proof'} type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
            onChange={event => setProof(event.target.files?.[0])} />
        </Field>
        <button type="submit" className={primaryButton} disabled={busy}>Enviar {kindLabel(kind)} para validação</button>
      </form>}
      <ErrorAlert error={error}/>
    </div>
  );
}

function ClockCard({ shift, refresh, user }: CardProps) {
  const { run, error, busy } = useAttendanceAction(refresh);
  const [showQr, setShowQr] = useState(false);
  const [confirm, setConfirm] = useState<'validate' | 'no_show'>();
  const [revision, setRevision] = useState<ClockKind>();
  const [reason, setReason] = useState('');
  const [clock] = useState(Date.now);
  const kind = nextMark(shift);
  const canMark = (shift.status === 'confirmed' || shift.status === 'checked_in') && shift.marks.length < 2;
  const validate = confirm === 'validate';
  return (
    <article className={cardClass + ' space-y-3 text-sm text-gray-700'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h3 className="font-semibold text-base text-gray-900">{shift.manager ? shift.provider_name : shift.team_name} · {occupationLabel(shift.occupation_slug)}</h3>
          <p>{shift.manager && shift.team_name + ' · '}{shift.unit} · {shift.sector}</p>
          <p className="flex items-center gap-2"><Clock3 size={16}/>{formatShift(shift)}</p>
        </div>
        <span className="rounded-full bg-gray-100 px-3 py-1 font-semibold">{attendanceStatus(shift)}</span>
      </div>
      {shift.marks.map(mark => <div key={mark.kind} className="rounded-lg bg-gray-50 p-3 space-y-1">
        <p className="font-medium">{mark.kind === 'in' ? 'Entrada' : 'Saída'} · {formatMoment(mark.worked_at)} · {methodLabels[mark.method]}</p>
        {mark.reason && <p className="break-words">{mark.reason}</p>}
        {mark.attachment && <button type="button" className={secondaryButton} disabled={busy}
          onClick={() => run(() => downloadProof(shift.id, mark.kind))}>Baixar comprovante de {kindLabel(mark.kind)}</button>}
        {shift.manager && !shift.validated_at && <button type="button" className={secondaryButton} disabled={busy}
          onClick={() => setRevision(mark.kind)}>Revisar {kindLabel(mark.kind)}</button>}
      </div>)}
      {revision && <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        void run(() => attendanceAction('return', shift.id, { kind: revision, reason }), 'Registro devolvido para correção.');
      }}>
        <Field label="Motivo da devolução" id={shift.id + '-revision'}
          hint={revision === 'in' ? 'Ao devolver a entrada, o profissional terá que registrar entrada e saída novamente.' : 'O profissional deverá registrar a saída novamente.'}>
          <textarea id={shift.id + '-revision'} className={inputClass} value={reason} maxLength={350} required onChange={event => setReason(event.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={dangerButton}>Devolver para correção</button>
          <button type="button" className={secondaryButton} onClick={() => setRevision(undefined)}>Cancelar</button>
        </div>
      </form>}
      {!shift.manager && shift.status === 'assigned' && <Link className={linkClass} to="?aba=agenda">Confirme sua presença na agenda antes de registrar o ponto</Link>}
      {canMark && (!shift.manager
        ? <ClockForm shift={shift} user={user} refresh={refresh}/>
        : <>
          <button className={secondaryButton} type="button" onClick={() => setShowQr(!showQr)}>
            <QrCode size={16}/>{showQr ? 'Ocultar QR Code' : 'Mostrar QR Code de ' + kindLabel(kind)}
          </button>
          {showQr && <RotatingCode id={shift.id} kind={kind}/>}
        </>)}
      {shift.manager && !shift.validated_at && shift.marks.length === 2 && !revision &&
        <button type="button" className={primaryButton} onClick={() => setConfirm('validate')}>Validar horários</button>}
      {shift.manager && clock >= Date.parse(shift.ends_at) && shift.marks.length === 0 && ['assigned','confirmed'].includes(shift.status) &&
        <button type="button" className={dangerButton} onClick={() => setConfirm('no_show')}>Marcar ausência</button>}
      {shift.validated_at && <Link to={'?aba=fechamento&turno=' + shift.id} className={linkClass}>Ver fechamento</Link>}
      <ConfirmDialog open={!!confirm} busy={busy} title={validate ? 'Validar os horários?' : 'Registrar ausência?'} danger={!validate}
        confirmLabel={validate ? 'Validar' : 'Marcar ausência'} onCancel={() => setConfirm(undefined)}
        onConfirm={() => {
          setConfirm(undefined);
          void run(() => attendanceAction(validate ? 'validate' : 'no_show', shift.id), validate ? 'Horários validados.' : 'Ausência registrada.');
        }}>
        {validate ? 'Os horários não poderão ser alterados após a validação. O valor ficará disponível para fechamento.'
          : 'Depois do fim do plantão, a ausência encerra a escala sem cobrança. Essa ação não poderá ser desfeita.'}
      </ConfirmDialog>
      <ErrorAlert error={error} />
    </article>
  );
}

export default function Ponto(props: AttendanceProps) {
  const { shifts, data, error, loading, active, clearActive, changed } = useAttendance(props);
  const ordered = shifts.filter(s => active || !s.validated_at && s.status !== 'no_show')
    .sort((a, b) => b.marks.length - a.marks.length || Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return (
    <section aria-label="Registro de ponto" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900">{props.manager ? 'Ponto da equipe' : 'Meu ponto'}</h2>
        <div className="flex flex-wrap gap-2">
          {active && <button className={secondaryButton} type="button" onClick={clearActive}>Todos os plantões</button>}
          {loading && <span role="status">Atualizando ponto…</span>}
        </div>
      </div>
      <ErrorAlert error={error} />
      {data && ordered.length === 0 && <p className={cardClass}>Nenhum ponto pendente. Consulte os registros validados em <Link className={linkClass} to="?aba=fechamento">Relatórios</Link>.</p>}
      {data && ordered.map(s => <ClockCard key={s.id + s.status + s.marks.length} shift={s} user={data.user_id} refresh={changed}/>)}
    </section>
  );
}
