import { useState, type FormEvent } from 'react';
import { Bell, MessageSquare, Send } from 'lucide-react';
import { teamAction, type ShiftDashboard, type ShiftTeam } from '../../services/teamShifts';
import { formatDateTimeBR } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import { cardClass, inputClass, labelClass, primaryButton } from '../ui/classes';

interface Props {
  dashboard: ShiftDashboard;
  refresh: () => void;
}

function TeamBoard({ dashboard, refresh, team }: Props & { team: ShiftTeam }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>(null);
  const messages = dashboard.messages.filter(row => row.team_id === team.id);
  const alerts = dashboard.alerts.filter(row => row.team_id === team.id);
  const members = new Map(dashboard.members.filter(m => m.team_id === team.id).map(m => [m.user_id, m.name]));

  const save = async (enabled?: boolean) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError(null);
    try {
      if (enabled === undefined) {
        await teamAction('message', { team_id: team.id, body: draft.trim() });
        setDraft('');
        setNotice('Recado enviado à equipe.');
      } else {
        await teamAction('alerts', { team_id: team.id, enabled });
        setNotice(enabled ? 'Avisos ativados.' : 'Avisos desativados.');
      }
      refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim()) void save();
  };

  return <div className="grid gap-4 md:grid-cols-2 items-start">
    <section className={cardClass} aria-labelledby="shift-messages">
      <h2 id="shift-messages" className="flex items-center gap-2 font-semibold"><MessageSquare size={18} aria-hidden /> Recados da equipe</h2>
      <form onSubmit={send} className="mt-4 space-y-2">
        <label className={labelClass} htmlFor="shift-message">Escrever para {team.name}</label>
        <textarea id="shift-message" rows={3} required maxLength={500} disabled={busy}
          aria-describedby="shift-privacy" className={inputClass} value={draft} onChange={e => setDraft(e.target.value)} />
        <p id="shift-privacy" className="text-sm text-gray-600">Todos da equipe podem ler. Evite dados de pacientes, documentos e informações pessoais.</p>
        <button className={primaryButton} disabled={!draft.trim() || busy}><Send size={16} aria-hidden /> Enviar recado</button>
      </form>
      <div className="mt-3 space-y-2">
        <ErrorAlert error={error} />
        <p role="status" className="text-sm text-gray-700">{notice}</p>
      </div>
      {messages.length === 0 ? <p className="text-sm text-gray-600">Nenhum recado nesta equipe.</p> :
        <ol className="divide-y divide-gray-100">
          {messages.map(row => <li key={row.id} className="py-3 text-sm">
            <div className="flex flex-wrap justify-between gap-1">
              <strong className="break-words">{row.user_id === dashboard.user_id ? 'Você' : members.get(row.user_id) || 'Integrante'}</strong>
              <time className="text-gray-600" dateTime={row.created_at}>{formatDateTimeBR(row.created_at)}</time>
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{row.body}</p>
          </li>)}
        </ol>}
    </section>
    <section className={cardClass} aria-labelledby="shift-alerts">
      <h2 id="shift-alerts" className="flex items-center gap-2 font-semibold"><Bell size={18} aria-hidden /> Meus avisos</h2>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm my-2">
        <input type="checkbox" checked={team.alerts} disabled={busy} className="size-5 accent-primary"
          onChange={e => void save(e.target.checked)} />
        Receber avisos desta escala no Work Easy
      </label>
      {alerts.length === 0 ? <p className="text-sm text-gray-600">Ainda não há avisos para você nesta equipe.</p> :
        <ol className="divide-y divide-gray-100">
          {alerts.map(row => <li key={row.id} className="py-3 text-sm">
            <p className="break-words">{row.body}</p>
            <time className="text-gray-600" dateTime={row.created_at}>{formatDateTimeBR(row.created_at)}</time>
          </li>)}
        </ol>}
    </section>
  </div>;
}

export default function Comunicacao({ dashboard, refresh }: Props) {
  const [selected, setSelected] = useState('');
  const team = dashboard.teams.find(row => row.id === selected) ?? dashboard.teams[0];
  if (!team) return <p className={cardClass}>Entre em uma equipe para ver os avisos e enviar recados.</p>;
  return <div className="space-y-4">
    {dashboard.teams.length > 1 && <div className="max-w-md">
      <label className={labelClass} htmlFor="shift-board-team">Equipe de comunicação</label>
      <select className={inputClass} id="shift-board-team" value={team.id} onChange={e => setSelected(e.target.value)}>
        {dashboard.teams.map(item => <option key={item.id} value={item.id}>{item.name} · {item.unit} · {item.sector}</option>)}
      </select>
    </div>}
    <TeamBoard dashboard={dashboard} refresh={refresh} team={team} key={dashboard.user_id + team.id} />
  </div>;
}
