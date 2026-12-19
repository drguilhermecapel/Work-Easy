import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { timeOf, weekdayOf } from '../../services/proFormat';
import type { TeamShift } from '../../services/teamShifts';
import Button from '../ui/Button';
import Card from '../ui/Card';
import EmptyState from '../ui/EmptyState';
import Field from '../ui/Field';
import { inputClass, linkClass } from '../ui/classes';
import {
  advance, calendarDays, calendarLabel, calendarRange, dateParam, daysOf, occupationLabel,
  type ShiftPanelProps, type View,
} from './agenda';
import Plantao from './Plantao';
import Publicar from './Publicar';

const views = { dia: 'Dia', semana: 'Semana', mes: 'Mês', lista: 'Lista' } as const;
const viewKeys = Object.keys(views) as View[];
const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

interface ScheduleProps extends ShiftPanelProps {
  now: number;
  vacancies?: boolean;
}

function Rows({ shifts, ...props }: ScheduleProps & { shifts: TeamShift[] }) {
  const [limit, setLimit] = useState(20);
  if (!shifts.length) return <EmptyState>Nenhum plantão encontrado com esses filtros.</EmptyState>;
  return (
    <>
      <ul className="space-y-3">
        {shifts.slice(0, limit).map(shift => <Plantao key={shift.id} shift={shift} {...props} />)}
      </ul>
      {shifts.length > limit && <Button variant="secondary" onClick={() => setLimit(limit + 20)}>Mostrar mais plantões</Button>}
    </>
  );
}

export default function Escala(props: ScheduleProps) {
  const { manager, dashboard, now, vacancies } = props;
  const [params] = useSearchParams();
  const [view, setView] = useState<View>(params.has('dia') ? 'dia' : 'semana');
  const [day, setDay] = useState(() => dateParam(params.get('dia')));
  const [mine, setMine] = useState(!manager);
  const [occupation, setOccupation] = useState('');
  const [past, setPast] = useState(false);
  const [applied, setApplied] = useState(false);
  const today = todayInSaoPaulo(new Date(now));
  const shifts = dashboard.shifts.filter(shift => vacancies
    ? shift.status === 'open' && Date.parse(shift.starts_at) > now
    : !mine || shift.provider_id === dashboard.user_id);
  const withApplications = new Set(dashboard.applications.filter(row => row.status === 'applied' &&
    (manager || row.provider_id === dashboard.user_id)).map(row => row.shift_id));
  const options = [...new Set(shifts.map(shift => shift.occupation_slug))].sort((a, b) =>
    occupationLabel(a).localeCompare(occupationLabel(b), 'pt-BR'));
  const filtered = shifts.filter(shift => (!occupation || !options.includes(occupation) || shift.occupation_slug === occupation)
    && (!vacancies || !applied || withApplications.has(shift.id)));
  const range = calendarRange(day, view);
  const blockedPeriods = dashboard.blocks.map(daysOf);
  const dated = filtered.map(shift => ({ shift, ...daysOf(shift) }));
  const listed = vacancies ? filtered : view === 'lista'
    ? filtered.filter(shift => (Date.parse(shift.ends_at) <= now) === past)
    : dated.filter(row => row.first <= range.last && row.last >= range.first).map(row => row.shift);
  if (!vacancies && view === 'lista' && past) listed.reverse();
  const days = calendarDays(day, view);
  const chooseDay = (date: string) => {
    setDay(date);
    setView('dia');
  };

  return (
    <div className="space-y-4">
      {vacancies && manager && dashboard.teams.length > 0 && <Publicar {...props} />}
      <Card as="section" className="space-y-4">
        {!manager && !vacancies && <h2 className="sr-only">Agenda de plantões</h2>}
        <div className="flex items-end gap-3 justify-between flex-wrap">
          {vacancies
            ? <div>
              <h2 className="font-bold text-lg">Vagas abertas</h2>
              <label className="flex items-center gap-2 text-sm mt-1">
                <input type="checkbox" checked={applied} onChange={event => setApplied(event.target.checked)} />
                {manager ? 'Só vagas com candidatos' : 'Só minhas candidaturas'}
              </label>
            </div>
            : manager ? <h2 className="font-bold text-lg">Escala das equipes</h2> :
              <div className="flex gap-2" role="group" aria-label="Quem aparece na agenda">
                <Button variant={mine ? 'primary' : 'secondary'} aria-pressed={mine} onClick={() => setMine(true)}>Meus plantões</Button>
                <Button variant={!mine ? 'primary' : 'secondary'} aria-pressed={!mine} onClick={() => setMine(false)}>Equipe</Button>
              </div>}
          <Field id="filtro-servico" label="Serviço" className="w-full sm:max-w-xs">
            <select className={inputClass} id="filtro-servico" value={options.includes(occupation) ? occupation : ''}
              onChange={event => setOccupation(event.target.value)}>
              <option value="">Todos os serviços</option>
              {options.map(slug => <option key={slug} value={slug}>{occupationLabel(slug)}</option>)}
            </select>
          </Field>
        </div>
        {!vacancies && <>
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <div role="group" aria-label="Visualização da agenda" className="inline-flex rounded-xl bg-gray-50 p-1">
              {viewKeys.map(key => <button type="button" key={key} aria-pressed={view === key}
                className={`px-2 sm:px-4 py-2 rounded-lg font-semibold text-sm ${view === key ? 'bg-white text-primary shadow-xs' : 'text-gray-600'}`}
                onClick={() => setView(key)}>{views[key]}</button>)}
            </div>
            {view === 'lista' ? <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={past} onChange={event => setPast(event.target.checked)} /> Mostrar anteriores
            </label> : <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setDay(today)}>Hoje</Button>
              <input aria-label="Ir para a data" className={`${inputClass} min-w-0`} type="date" value={day}
                onChange={event => { if (event.target.value) setDay(dateParam(event.target.value)); }} />
            </div>}
          </div>
          {view !== 'lista' && <div className="flex items-center justify-between gap-1">
            <button type="button" aria-label="Período anterior" className="p-2 rounded-xl hover:bg-gray-50"
              onClick={() => setDay(advance(day, view, -1))}><ChevronLeft aria-hidden="true" size={18} /></button>
            <h2 className="font-bold text-center text-sm sm:text-base first-letter:uppercase" aria-live="polite">{calendarLabel(day, view)}</h2>
            <button type="button" aria-label="Próximo período" className="p-2 rounded-xl hover:bg-gray-50"
              onClick={() => setDay(advance(day, view, 1))}><ChevronRight aria-hidden="true" size={18} /></button>
          </div>}
          {(view === 'semana' || view === 'mes') &&
            <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5" role="group" aria-label="Escolha um dia para ver os plantões">
              {weekdays.map(label => <span key={label} className="text-gray-600 text-xs text-center font-semibold">{label}</span>)}
              {days.map((date, index) => {
                const rows = dated.filter(row => row.first <= date && row.last >= date);
                const blocked = !manager && blockedPeriods.some(({ first, last }) => first <= date && last >= date);
                return (
                  <button type="button" key={date} onClick={() => chooseDay(date)} aria-current={date === today ? 'date' : undefined}
                    aria-label={`${formatDateBR(date)}, ${rows.length} ${rows.length === 1 ? 'plantão' : 'plantões'}${blocked ? ', com bloqueio' : ''}`}
                    style={index === 0 ? { gridColumnStart: ((weekdayOf(date) + 6) % 7) + 1 } : undefined}
                    className={`min-w-0 min-h-16 sm:min-h-20 p-1 sm:p-2 flex flex-col items-center sm:items-start rounded-lg border text-sm hover:border-primary ${date === today ? 'border-primary bg-primary/5' : 'border-gray-100'}`}>
                    <span className="font-semibold">{Number(date.slice(-2))}</span>
                    {rows.length > 0 && <>
                      <span className="sm:hidden text-xs text-primary font-semibold">{rows.length}</span>
                      <span className="hidden sm:block text-xs text-primary font-semibold truncate w-full text-left">
                        {rows[0].first < date ? 'Em curso' : timeOf(new Date(rows[0].shift.starts_at))}
                        {rows.length > 1 && ` +${rows.length - 1}`}
                      </span>
                    </>}
                    {blocked && <span className="text-amber-800 rounded-sm bg-amber-100 text-xs">
                      <span className="sm:hidden">!</span><span className="hidden sm:inline">Bloqueio</span>
                    </span>}
                  </button>
                );
              })}
            </div>}
          {mine && !manager && !listed.length && <p className="text-sm text-gray-600">
            Quer trabalhar em outro horário? <Link to="?aba=vagas" className={linkClass}>Ver vagas da equipe</Link>
          </p>}
        </>}
      </Card>
      <Rows shifts={listed} {...props} />
    </div>
  );
}
