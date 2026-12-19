import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { groupFamilies } from '../../catalog/groups.mjs';
import { formatDateBR } from '../../lib/timezone';
import { formatCents } from '../../lib/money';
import { addDays, parseReaisToCents } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Field from '../ui/Field';
import { inputClass } from '../ui/classes';
import { shiftPeriod, type ShiftPanelProps } from './agenda';
import Horarios from './Horarios';
import { useShiftAction } from './useShiftAction';

export default function Publicar({ dashboard, refresh }: ShiftPanelProps) {
  const { run, busy, error } = useShiftAction(refresh);
  const [open, setOpen] = useState(!dashboard.shifts.length);
  const [team, setTeam] = useState(dashboard.teams[0]?.id ?? '');
  const [occupation, setOccupation] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [price, setPrice] = useState('');
  const [intermediated, setIntermediated] = useState(true);
  const [count, setCount] = useState('1');
  const [interval, setIntervalDays] = useState('7');
  const period = shiftPeriod(from, to);
  const tooLong = period && Date.parse(period.ends_at) - Date.parse(period.starts_at) > 86_400_000;
  const cents = parseReaisToCents(price);
  const validPrice = cents !== null && cents <= 10_000_000 && (!intermediated || cents > 0);
  const copies = Number(count);
  const days = copies > 1 ? Number(interval) : 7;
  const validSeries = copies >= 1 && copies <= 52 && days >= 1 && days <= 365 && Number.isInteger(copies) && Number.isInteger(days);
  const selected = dashboard.teams.find(row => row.id === team);
  const families = groupFamilies(dashboard.publish_occupations
    .map(slug => findOccupation(slug) ?? { slug, name: slug, family: 'Outros serviços', areaSlug: '' })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !occupation || !period || tooLong || !validPrice || !validSeries) return;
    const result = await run('publish', {
      team_id: selected.id, occupation_slug: occupation, ...period, rate_cents: cents,
      intermediated, count: copies, repeat_days: days,
    }, copies === 1 ? 'Vaga publicada.' : `${copies} vagas publicadas.`);
    if (result) {
      setOpen(false);
      setFrom('');
      setTo('');
      setCount('1');
    }
  };

  return (
    <Card as="section">
      <Button variant={open ? 'secondary' : 'primary'} aria-expanded={open} onClick={() => setOpen(!open)}>
        {!open && <Plus size={16} aria-hidden="true" />} {open ? 'Fechar formulário' : 'Publicar vagas'}
      </Button>
      {open && <form aria-label="Publicar vagas" className="mt-4 space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="vaga-equipe" label="Equipe" className="min-w-0">
            <select id="vaga-equipe" className={inputClass} required value={selected?.id ?? ''} onChange={event => setTeam(event.target.value)}>
              <option value="">Escolha a equipe</option>
              {dashboard.teams.map(row => <option key={row.id} value={row.id}>{row.name} · {row.unit} · {row.sector}</option>)}
            </select>
          </Field>
          <Field id="vaga-servico" label="Serviço exigido" className="min-w-0">
            <select id="vaga-servico" className={inputClass} value={occupation} required onChange={event => setOccupation(event.target.value)}>
              <option value="">Escolha um serviço</option>
              {families.map(family => <optgroup key={family.key} label={family.name}>
                {family.items.map(service => <option key={service.slug} value={service.slug}>{service.name}</option>)}
              </optgroup>)}
            </select>
          </Field>
        </div>
        <p className="text-sm text-gray-600">
          Cada vaga exige habilitação no serviço escolhido. {selected && `Nesta equipe, o limite é de ${selected.max_weekly_hours} h semanais e o descanso mínimo é de ${selected.min_rest_hours} h.`}
        </p>
        <Horarios from={from} to={to} setFrom={setFrom} setTo={setTo} />
        {from && to && (!period || tooLong) &&
          <p className="text-sm text-red-700" role="alert">O término deve ser depois do início e a duração máxima é de 24 horas.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="vaga-valor" label="Valor por plantão (R$)" error={price && !validPrice ? 'Confira o valor e use vírgula para os centavos.' : undefined}>
            <input id="vaga-valor" className={inputClass} placeholder="Ex. 350,00" required inputMode="decimal"
              value={price} onChange={event => setPrice(event.target.value)} />
          </Field>
          <Field id="vaga-total" label="Número de plantões" hint="Até 52 por publicação.">
            <input id="vaga-total" className={inputClass} type="number" min={1} max={52} required
              value={count} onChange={event => setCount(event.target.value)} />
          </Field>
          {copies > 1 && <Field id="vaga-intervalo" label="Repetir a cada (dias)" hint="Use 7 para repetir toda semana.">
            <input id="vaga-intervalo" className={inputClass} type="number" min={1} max={365} required
              value={interval} onChange={event => setIntervalDays(event.target.value)} />
          </Field>}
        </div>
        <fieldset className="space-y-2 text-sm">
          <legend className="font-semibold mb-1">Pagamento</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <label className="flex gap-2 items-center">
              <input type="radio" name="pagamento" checked={intermediated} onChange={() => setIntermediated(true)} />
              Pelo Work Easy
            </label>
            <label className="flex gap-2 items-center">
              <input type="radio" name="pagamento" checked={!intermediated} onChange={() => setIntermediated(false)} />
              Escala interna
            </label>
          </div>
          <p className="text-gray-600">{intermediated
            ? 'O contratante paga o valor anunciado. Em serviços liberados e com termos aceitos, o Work Easy desconta 10% do repasse. Nos demais, a comissão é zero.'
            : 'A equipe acerta os valores diretamente, sem cobrança nem comissão pelo Work Easy.'}</p>
        </fieldset>
        {validSeries && period && !tooLong && validPrice &&
          <p className="text-sm rounded-xl p-3 bg-gray-50" role="status">
            {copies === 1 ? '1 plantão' : `${copies} plantões de ${formatDateBR(from.slice(0, 10))} até ${formatDateBR(addDays(from.slice(0, 10), days * (copies - 1)))}`}
            {' · '}Total previsto de {formatCents(copies * cents)}
          </p>}
        <ErrorAlert error={error} />
        <Button type="submit" disabled={busy || !period || !!tooLong || !validPrice || !validSeries || !occupation || !selected}>
          {copies > 1 ? `Publicar ${copies} vagas` : 'Publicar vaga'}
        </Button>
      </form>}
    </Card>
  );
}
