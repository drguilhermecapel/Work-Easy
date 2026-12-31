import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, UserPlus, Users } from 'lucide-react';
import type { ShiftTeam } from '../../services/teamShifts';
import ErrorAlert from '../ErrorAlert';
import { ConfirmButton, CopyButton } from '../pro/ui';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Field from '../ui/Field';
import { inputClass, linkClass } from '../ui/classes';
import { occupationLabel, type ShiftPanelProps } from './agenda';
import { useShiftAction } from './useShiftAction';

function NovaEquipe({ refresh, startOpen }: { refresh: () => void; startOpen: boolean }) {
  const { run, busy, error } = useShiftAction(refresh);
  const [gps, setGps] = useState(false);
  const [open, setOpen] = useState(startOpen);
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const result = await run('create_team', {
      name: value('name'), unit: value('unit'), sector: value('sector'),
      min_rest_hours: Number(value('rest')), max_weekly_hours: Number(value('hours')),
      ...(gps && { latitude: Number(value('lat')), longitude: Number(value('lon')), radius_m: Number(value('radius')) }),
    }, 'Equipe criada. Agora você pode convidar profissionais.');
    if (result) {
      form.reset();
      setGps(false);
      setOpen(false);
    }
  };

  return (
    <Card as="section">
      <button type="button" className="flex gap-2 items-center font-semibold text-primary" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <Users size={18} aria-hidden="true" /> {open ? 'Fechar cadastro de equipe' : 'Criar equipe'}
      </button>
      {open && <form aria-label="Criar equipe" onSubmit={create} className="mt-4 space-y-4">
        <p className="text-sm text-gray-600">Cada equipe tem uma escala privada. Só participa quem receber um convite seu.</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field id="equipe-nome" label="Nome da equipe">
            <input id="equipe-nome" name="name" placeholder="Ex. Equipe da manhã" required maxLength={100} className={inputClass} />
          </Field>
          <Field id="equipe-unidade" label="Unidade">
            <input id="equipe-unidade" name="unit" placeholder="Ex. Unidade Centro" required maxLength={100} className={inputClass} />
          </Field>
          <Field id="equipe-setor" label="Setor">
            <input id="equipe-setor" name="sector" placeholder="Ex. Recepção" required maxLength={100} className={inputClass} />
          </Field>
        </div>
        <fieldset className="grid sm:grid-cols-2 gap-3">
          <legend className="mb-2 font-semibold">Regras da escala</legend>
          <Field id="equipe-descanso" label="Descanso mínimo entre plantões (h)">
            <input type="number" id="equipe-descanso" name="rest" required min={0} max={48} defaultValue={0} className={inputClass} />
          </Field>
          <Field id="equipe-jornada" label="Limite de horas por semana">
            <input type="number" id="equipe-jornada" name="hours" required min={1} max={168} defaultValue={60} className={inputClass} />
          </Field>
        </fieldset>
        <label className="flex gap-2 items-center text-sm">
          <input type="checkbox" checked={gps} onChange={event => setGps(event.target.checked)} />
          Permitir registro de ponto por GPS no local de trabalho
        </label>
        {gps && <div className="grid gap-3 sm:grid-cols-3">
          <Field id="equipe-latitude" label="Latitude">
            <input id="equipe-latitude" name="lat" type="number" min={-90} max={90} step="any" className={inputClass} required />
          </Field>
          <Field id="equipe-longitude" label="Longitude">
            <input id="equipe-longitude" name="lon" type="number" min={-180} max={180} step="any" className={inputClass} required />
          </Field>
          <Field id="equipe-raio" label="Raio permitido (m)">
            <input id="equipe-raio" name="radius" type="number" min={25} max={2000} defaultValue={150} className={inputClass} required />
          </Field>
        </div>}
        <ErrorAlert error={error} />
        <Button type="submit" disabled={busy}>Salvar equipe</Button>
      </form>}
    </Card>
  );
}

function EntrarEquipe({ dashboard, refresh }: ShiftPanelProps) {
  const [code, setCode] = useState('');
  const { busy, error, run } = useShiftAction(refresh);
  const eligible = dashboard.occupations.length > 0;
  return (
    <Card as="section" className="space-y-3">
      <h2 className="font-semibold flex gap-2 items-center"><UserPlus size={18} className="text-primary" aria-hidden="true" /> Entrar em uma equipe</h2>
      {eligible ? <form aria-label="Entrar em uma equipe" className="flex flex-wrap items-end gap-3" onSubmit={async event => {
        event.preventDefault();
        if (await run('join', { code: code.trim() }, 'Você entrou na equipe.')) setCode('');
      }}>
        <Field id="codigo-convite" label="Código de convite do gestor" className="grow">
          <input id="codigo-convite" className={inputClass} value={code} spellCheck={false} autoComplete="off"
            onChange={event => setCode(event.target.value)} required />
        </Field>
        <Button type="submit" disabled={busy || !code.trim()}>Entrar na equipe</Button>
      </form> : <p className="text-gray-600 text-sm">
        Para entrar com um convite, você precisa de cadastro profissional aprovado em um serviço que aceite plantões.{' '}
        <Link className={linkClass} to="/pro/cadastro">Consultar cadastro</Link>
      </p>}
      <ErrorAlert error={error} />
    </Card>
  );
}

function Equipe({ team, dashboard, manager, refresh }: ShiftPanelProps & { team: ShiftTeam }) {
  const { run, busy, error } = useShiftAction(refresh);
  const [invite, setInvite] = useState('');
  const members = dashboard.members.filter(member => member.team_id === team.id);
  return (
    <Card as="section" className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-lg font-bold break-words">{team.name}</h2>
          <p className="text-gray-600 text-sm break-words">{team.unit} · {team.sector}</p>
        </div>
        {manager ? <Button disabled={busy} onClick={async () => {
          const result = await run('invite', { team_id: team.id }, 'Convite gerado.');
          if (result?.code) setInvite(result.code);
        }}><UserPlus size={16} aria-hidden="true" /> {invite ? 'Gerar outro convite' : 'Gerar convite'}</Button> :
          <ConfirmButton label="Sair da equipe" question={`Sair de ${team.name}? Para voltar, você precisará de outro convite.`}
            confirmLabel="Sim, sair" disabled={busy}
            onConfirm={async () => { await run('leave', { team_id: team.id }, 'Você saiu da equipe.'); }} />}
      </div>
      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600">
        <span>Até {team.max_weekly_hours} h por semana</span>
        <span>Descanso mínimo de {team.min_rest_hours} h</span>
        {(team.gps_enabled ?? team.latitude !== null) && <span className="inline-flex gap-1 items-center">
          <MapPin size={14} aria-hidden="true" /> Ponto por GPS em um raio de {team.radius_m} m
        </span>}
      </div>
      {invite && <div className="space-y-2 rounded-xl bg-gray-50 p-3 text-sm">
        <p>Compartilhe este código em particular. É de uso único e vale por 7 dias.</p>
        <code className="block break-all select-all">{invite}</code>
        <CopyButton text={invite} label="Copiar código" />
      </div>}
      <ErrorAlert error={error} />
      <details className="border-t border-gray-100 pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Participantes e habilitações ({members.length})</summary>
        <ul className="divide-y divide-gray-100">
          {members.map(member => (
            <li key={member.user_id} className="flex flex-wrap items-center justify-between py-3 gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold break-words">
                  {member.name || 'Participante'}{member.user_id === dashboard.user_id && ' (você)'}
                </p>
                <p className="text-gray-600">
                  {member.user_id === team.manager_id ? 'Gestão da equipe' :
                    member.occupations.map(occupationLabel).join(', ') || 'Sem habilitação para plantões'}
                </p>
              </div>
              {manager && member.user_id !== team.manager_id &&
                <ConfirmButton label="Remover da equipe" confirmLabel="Sim, remover" disabled={busy}
                  question={`Remover ${member.name} desta equipe? Os convites ainda não usados deixam de valer: quem for entrar precisará de outro.`}
                  onConfirm={async () => {
                    // The database ends the invitations with the removal, so the code on the screen goes away too
                    if (await run('remove', { team_id: team.id, user_id: member.user_id }, 'Profissional removido da equipe.')) setInvite('');
                  }} />}
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

export default function Equipes(props: ShiftPanelProps) {
  return (
    <div className="space-y-4">
      {props.manager ? <NovaEquipe refresh={props.refresh} startOpen={!props.dashboard.teams.length} /> : <EntrarEquipe {...props} />}
      {props.dashboard.teams.map(team => <Equipe key={team.id} team={team} {...props} />)}
    </div>
  );
}
