import { useState, type FormEvent } from 'react';
import { inputClass, secondaryButton } from '../../components/admin/styles';
import { EmptyState, Field } from '../../components/admin/ui';
import { useModeAction } from '../../components/mobility/modes/modeState';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { lastBookableDayInSaoPaulo, todayInSaoPaulo } from '../../lib/timezone';
import {
  rideTaxiMoto,
  type MotoClearance,
  type TaxiFareKind,
  type TaxiFareRule,
  type TaxiMotoDriver,
  type TaxiPermit,
} from '../../services/rideTaxiMoto';
import { FormButtons, Money, Num, Panel, Pick, Problem, Text, Until } from './rideRegistryUi';
import { centsToInput, parseReaisToCents, row, untilDay, untilInstant, untilText } from './rideRegistryFormat';

// Taxi and moto by local regime (PAR-603): the taxi permits, the admitted fare rule of each pickup
// area (meter or fixed table) and the moto clearances. Separate registries with separate rules;
// the database stays the authority on every one of them.

const REF_HINT = 'Referência da evidência, sem número de documento: letras, números e . _ : / -, de 3 a 100 caracteres.';
const KINDS: Record<TaxiFareKind, string> = { meter: 'Taxímetro', table: 'Tabela de preço fixo' };
type Reload = () => void;
const driverName = (drivers: TaxiMotoDriver[], id: string, label: string | null) =>
  label ?? drivers.find((d) => d.id === id)?.label ?? 'Motorista sem nome no cadastro';

function DriverPick({ id, drivers, value, onChange, locked }: { id: string; drivers: TaxiMotoDriver[]; value: string; onChange: (v: string) => void; locked: boolean }) {
  return (
    <Field id={id} label="Motorista aprovado">
      <select id={id} className={inputClass} required disabled={locked} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione</option>
        {drivers.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function PermitForm({ permit, drivers, reload, close }: { permit?: TaxiPermit; drivers: TaxiMotoDriver[]; reload: Reload; close: () => void }) {
  const action = useModeAction(reload);
  const [driver, setDriver] = useState(permit?.driver_id ?? '');
  const [ref, setRef] = useState(permit?.permit_ref ?? '');
  const [city, setCity] = useState(permit?.municipality ?? '');
  const [until, setUntil] = useState(untilDay(permit?.valid_until ?? null));
  const [problem, setProblem] = useState('');
  const id = 'alvara-' + (permit?.driver_id ?? 'novo');
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = untilInstant(until);
    if (!driver) return setProblem('Escolha o motorista.');
    if (!validUntil) return setProblem('Informe até quando o alvará vale.');
    setProblem('');
    const input = { driver, ref: ref.trim(), city: city.trim(), validUntil };
    void action.run('permit:' + JSON.stringify(input), async () => {
      await rideTaxiMoto.savePermit(input.driver, input.ref, input.city, input.validUntil);
      return `Alvará de táxi salvo para ${driverName(drivers, driver, permit?.driver_label ?? null)}.`;
    });
  }
  return (
    <form className="space-y-3" onSubmit={submit} aria-label={permit ? 'Alterar alvará de táxi' : 'Cadastrar alvará de táxi'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <DriverPick id={id + '-motorista'} drivers={drivers} value={driver} onChange={setDriver} locked={!!permit} />
        <Text id={id + '-ref'} label="Referência do alvará" value={ref} onChange={setRef} max={100} hint={REF_HINT} />
        <Text id={id + '-municipio'} label="Município do alvará" value={city} onChange={setCity} max={80} />
        <Until id={id + '-validade'} value={until} onChange={setUntil} />
      </div>
      <Problem text={problem} />
      <FormButtons busy={action.busy} save="Salvar alvará" cancel={close} />
      {action.message}
    </form>
  );
}

type Entry = { destination: string; price: string };
function FareForm({ rule, areas, reload, close }: { rule?: TaxiFareRule; areas: string[]; reload: Reload; close: () => void }) {
  const action = useModeAction(reload);
  const [area, setArea] = useState(rule?.area ?? '');
  const [kind, setKind] = useState<TaxiFareKind>(rule?.kind ?? 'meter');
  const [flag, setFlag] = useState(rule?.flag_cents != null ? centsToInput(rule.flag_cents) : '');
  const [km, setKm] = useState(rule?.km_cents != null ? centsToInput(rule.km_cents) : '');
  const [minute, setMinute] = useState(rule?.minute_cents != null ? centsToInput(rule.minute_cents) : '');
  const [entries, setEntries] = useState<Entry[]>(rule?.entries.map((e) => ({ destination: e.destination, price: centsToInput(e.cents) })) ?? []);
  const [reference, setReference] = useState(rule?.reference ?? '');
  const [reviewed, setReviewed] = useState(rule?.reviewed_ref ?? '');
  const [until, setUntil] = useState(untilDay(rule?.valid_until ?? null));
  const [problem, setProblem] = useState('');
  const id = 'tarifa-' + (rule?.id ?? 'nova');
  const setEntry = (i: number, change: Partial<Entry>) => setEntries(entries.map((e, j) => (j === i ? { ...e, ...change } : e)));
  // Zero is a valid meter component; parseReaisToCents answers null for it.
  const meterCents = (text: string) => (/^\s*0+([.,]0{1,2})?\s*$/.test(text) ? 0 : parseReaisToCents(text));
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = untilInstant(until);
    if (!area) return setProblem('Escolha a área de embarque.');
    if (!validUntil) return setProblem('Informe até quando a regra vale.');
    const parts = kind === 'meter' ? [meterCents(flag), meterCents(km), meterCents(minute)] : [null, null, null];
    if (kind === 'meter' && parts.some((p) => p == null)) return setProblem('Informe a bandeirada, o valor por km e o valor por minuto.');
    const priced = entries.map((e) => ({ destination: e.destination, cents: parseReaisToCents(e.price) }));
    if (kind === 'table' && (priced.length === 0 || priced.some((e) => !e.destination || !e.cents)))
      return setProblem('Informe ao menos um destino da tabela, cada um com o preço final.');
    if (new Set(priced.map((e) => e.destination)).size !== priced.length) return setProblem('Cada destino aparece uma vez na tabela.');
    setProblem('');
    const input = {
      area,
      kind,
      flag_cents: parts[0],
      km_cents: parts[1],
      minute_cents: parts[2],
      entries: kind === 'table' ? priced.map((e) => ({ destination: e.destination, cents: e.cents as number })) : [],
      reference: reference.trim(),
      reviewed_ref: reviewed.trim(),
      valid_until: validUntil,
    };
    // A new rule takes the key of this attempt as its id: a lost answer never creates a second rule.
    void action.run('fare:' + JSON.stringify(input), async (key) => {
      await rideTaxiMoto.saveFareRule({ ...input, id: rule?.id ?? key });
      return `Regra de tarifa de ${area} salva (${KINDS[kind].toLowerCase()}).`;
    });
  }
  return (
    <form className="space-y-3" onSubmit={submit} aria-label={rule ? `Alterar regra de tarifa de ${rule.area}` : 'Cadastrar regra de tarifa'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Pick id={id + '-area'} label="Área de embarque" value={area} onChange={setArea} options={areas} />
        <Field id={id + '-tipo'} label="Tipo de regra">
          <select id={id + '-tipo'} className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as TaxiFareKind)}>
            <option value="meter">{KINDS.meter}</option>
            <option value="table">{KINDS.table}</option>
          </select>
        </Field>
        {kind === 'meter' && (
          <>
            <Money id={id + '-bandeirada'} label="Bandeirada (R$)" value={flag} onChange={setFlag} />
            <Money id={id + '-km'} label="Valor por km (R$)" value={km} onChange={setKm} />
            <Money id={id + '-minuto'} label="Valor por minuto (R$)" value={minute} onChange={setMinute} />
          </>
        )}
        <Text id={id + '-ref'} label="Referência da regra admitida" value={reference} onChange={setReference} />
        <Text id={id + '-revisao'} label="Referência da revisão" value={reviewed} onChange={setReviewed} />
        <Until id={id + '-validade'} value={until} onChange={setUntil} />
      </div>
      {kind === 'table' && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-gray-800">Preço final por destino</legend>
          {entries.map((entry, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Pick id={`${id}-destino-${i}`} label={`Destino ${i + 1}`} value={entry.destination} onChange={(v) => setEntry(i, { destination: v })} options={areas} />
              <Money id={`${id}-preco-${i}`} label={`Preço até o destino ${i + 1} (R$)`} value={entry.price} onChange={(v) => setEntry(i, { price: v })} />
              <button type="button" className={secondaryButton} onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
                Retirar destino {i + 1}
              </button>
            </div>
          ))}
          <button type="button" className={secondaryButton} disabled={entries.length >= 60} onClick={() => setEntries([...entries, { destination: '', price: '' }])}>
            Incluir destino
          </button>
        </fieldset>
      )}
      <Problem text={problem} />
      <FormButtons busy={action.busy} save="Salvar regra de tarifa" cancel={close} />
      {action.message}
    </form>
  );
}

const listText = (text: string) =>
  text
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
function ClearanceForm({ clearance, drivers, areas, reload, close }: { clearance?: MotoClearance; drivers: TaxiMotoDriver[]; areas: string[]; reload: Reload; close: () => void }) {
  const action = useModeAction(reload);
  const [driver, setDriver] = useState(clearance?.driver_id ?? '');
  const [licence, setLicence] = useState(clearance?.licence_ref ?? '');
  const [vehicle, setVehicle] = useState(clearance?.vehicle_ref ?? '');
  const [regular, setRegular] = useState(clearance?.vehicle_regular ?? false);
  const [helmets, setHelmets] = useState(String(clearance?.helmets ?? 2));
  const [insurance, setInsurance] = useState(clearance?.insurance_ref ?? '');
  const [insuranceUntil, setInsuranceUntil] = useState(untilDay(clearance?.insurance_until ?? null));
  const [training, setTraining] = useState(clearance?.training_ref ?? '');
  const [chosen, setChosen] = useState<string[]>(clearance?.areas ?? []);
  const [roads, setRoads] = useState((clearance?.roads ?? []).join(', '));
  const [until, setUntil] = useState(untilDay(clearance?.valid_until ?? null));
  const [problem, setProblem] = useState('');
  const id = 'moto-' + (clearance?.driver_id ?? 'nova');
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = untilInstant(until);
    const insuredUntil = untilInstant(insuranceUntil);
    if (!driver) return setProblem('Escolha o motorista.');
    if (chosen.length === 0) return setProblem('Marque ao menos uma área permitida.');
    if (!validUntil || !insuredUntil) return setProblem('Informe a validade da liberação e a do seguro.');
    setProblem('');
    const input = {
      driver,
      licence_ref: licence.trim(),
      vehicle_ref: vehicle.trim(),
      vehicle_regular: regular,
      helmets: Number(helmets),
      insurance_ref: insurance.trim(),
      insurance_until: insuredUntil,
      training_ref: training.trim(),
      areas: [...chosen].sort(),
      roads: listText(roads),
      valid_until: validUntil,
    };
    void action.run('clearance:' + JSON.stringify(input), async () => {
      await rideTaxiMoto.saveClearance(input);
      return `Liberação de moto salva para ${driverName(drivers, driver, clearance?.driver_label ?? null)}.`;
    });
  }
  return (
    <form className="space-y-3" onSubmit={submit} aria-label={clearance ? 'Alterar liberação de moto' : 'Cadastrar liberação de moto'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <DriverPick id={id + '-motorista'} drivers={drivers} value={driver} onChange={setDriver} locked={!!clearance} />
        <Text id={id + '-cnh'} label="Referência da habilitação (categoria A)" value={licence} onChange={setLicence} max={100} hint={REF_HINT} />
        <Text id={id + '-veiculo'} label="Referência do registro do veículo" value={vehicle} onChange={setVehicle} max={100} />
        <Num id={id + '-capacetes'} label="Capacetes disponíveis" value={helmets} onChange={setHelmets} min={0} max={9} hint="Sem capacete para o passageiro a moto não é oferecida." />
        <Text id={id + '-seguro'} label="Referência do seguro" value={insurance} onChange={setInsurance} max={100} />
        <Field id={id + '-seguro-validade'} label="Seguro válido até (São Paulo)">
          <input id={id + '-seguro-validade'} type="date" className={inputClass} required min={todayInSaoPaulo()} max={lastBookableDayInSaoPaulo(new Date(), 720)} value={insuranceUntil} onChange={(e) => setInsuranceUntil(e.target.value)} />
        </Field>
        <Text id={id + '-curso'} label="Referência do curso" value={training} onChange={setTraining} max={100} />
        <Until id={id + '-validade'} value={until} onChange={setUntil} />
        <Field id={id + '-vias'} label="Vias permitidas (opcional)" hint="Separadas por vírgula. Em branco: nenhuma restrição de via cadastrada.">
          <input id={id + '-vias'} type="text" className={inputClass} maxLength={2000} value={roads} onChange={(e) => setRoads(e.target.value)} />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <input id={id + '-regular'} type="checkbox" className="h-4 w-4" checked={regular} onChange={(e) => setRegular(e.target.checked)} />
        <label htmlFor={id + '-regular'} className="text-sm text-gray-800">
          Veículo regular, conferido pela operação
        </label>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium text-gray-800">Áreas permitidas</legend>
        {areas.map((a, i) => (
          <div key={a} className="flex items-center gap-2">
            <input id={`${id}-area-${i}`} type="checkbox" className="h-4 w-4" checked={chosen.includes(a)} onChange={(e) => setChosen(e.target.checked ? [...chosen, a] : chosen.filter((x) => x !== a))} />
            <label htmlFor={`${id}-area-${i}`} className="text-sm text-gray-800">
              {a}
            </label>
          </div>
        ))}
      </fieldset>
      <Problem text={problem} />
      <FormButtons busy={action.busy} save="Salvar liberação" cancel={close} />
      {action.message}
    </form>
  );
}

function Editable({ title, children, form }: { title: string; children: React.ReactNode; form: (close: () => void) => React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={row}>
      <h4 className="font-semibold">{title}</h4>
      {children}
      <button type="button" className={secondaryButton} aria-pressed={editing} onClick={() => setEditing(!editing)}>
        Alterar {title}
      </button>
      {editing && form(() => setEditing(false))}
    </li>
  );
}

export default function RideModeTaxiMoto() {
  const { data, loading, error, reload } = useAsync(rideTaxiMoto.registry, 'registro-taxi-moto');
  const areas = data?.areas ?? [];
  const drivers = data?.drivers ?? [];
  const frame = { loading: loading && !data, error, simulation: data?.simulation };
  return (
    <div className="space-y-8">
      <Panel
        id="cadastro-alvaras"
        title="Alvarás de táxi"
        intro="Só o motorista com alvará válido recebe corrida de táxi, e um alvará nunca serve para moto. Outro administrador confere o motorista."
        addLabel="Cadastrar alvará"
        form={(close) => <PermitForm drivers={drivers} reload={reload} close={close} />}
        {...frame}
      >
        {data && data.permits.length === 0 && <EmptyState>Nenhum alvará cadastrado neste ambiente.</EmptyState>}
        {data && data.permits.length > 0 && (
          <ul className="space-y-3">
            {data.permits.map((p) => (
              <Editable key={p.driver_id} title={`alvará de ${driverName(drivers, p.driver_id, p.driver_label)}`} form={(close) => <PermitForm permit={p} drivers={drivers} reload={reload} close={close} />}>
                <p className="text-sm">
                  {p.municipality} · referência {p.permit_ref} · {untilText(p.valid_until)}
                </p>
              </Editable>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        id="cadastro-tarifas-taxi"
        title="Regras de tarifa do táxi"
        intro="Uma regra admitida por área de embarque: taxímetro (bandeirada, km e minuto) ou tabela de preço fixo por destino. O passageiro vê o preço final antes de aceitar; a nova regra vale para as próximas cotações."
        addLabel="Cadastrar regra de tarifa"
        form={(close) => <FareForm areas={areas} reload={reload} close={close} />}
        {...frame}
      >
        {data && data.fare_rules.length === 0 && <EmptyState>Nenhuma regra de tarifa cadastrada neste ambiente.</EmptyState>}
        {data && data.fare_rules.length > 0 && (
          <ul className="space-y-3">
            {data.fare_rules.map((r) => (
              <Editable key={r.id} title={`regra de ${r.area}`} form={(close) => <FareForm rule={r} areas={areas} reload={reload} close={close} />}>
                <p className="text-sm">
                  {KINDS[r.kind]}
                  {r.kind === 'meter'
                    ? ` · bandeirada ${formatCents(r.flag_cents ?? 0)} · ${formatCents(r.km_cents ?? 0)} por km · ${formatCents(r.minute_cents ?? 0)} por minuto`
                    : ` · ${r.entries.map((e) => `${e.destination} ${formatCents(e.cents)}`).join(' · ')}`}
                </p>
                <p className="text-sm text-gray-700">
                  Referência {r.reference} · revisão {r.reviewed_ref} · {untilText(r.valid_until)}
                </p>
              </Editable>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        id="cadastro-motos"
        title="Liberações de moto"
        intro="Habilitação, registro do veículo, capacetes, seguro, curso, áreas e vias permitidas. Sem capacete para o passageiro, com veículo irregular, liberação vencida ou área fora da liberação, a moto não é oferecida."
        addLabel="Cadastrar liberação de moto"
        form={(close) => <ClearanceForm drivers={drivers} areas={areas} reload={reload} close={close} />}
        {...frame}
      >
        {data && data.clearances.length === 0 && <EmptyState>Nenhuma liberação de moto cadastrada neste ambiente.</EmptyState>}
        {data && data.clearances.length > 0 && (
          <ul className="space-y-3">
            {data.clearances.map((c) => (
              <Editable key={c.driver_id} title={`liberação de ${driverName(drivers, c.driver_id, c.driver_label)}`} form={(close) => <ClearanceForm clearance={c} drivers={drivers} areas={areas} reload={reload} close={close} />}>
                <p className="text-sm">
                  {c.vehicle_regular ? 'Veículo regular' : 'Veículo irregular'} · {c.helmets} {c.helmets === 1 ? 'capacete' : 'capacetes'} · áreas {c.areas.join(', ')}
                  {c.roads.length > 0 ? ' · vias ' + c.roads.join(', ') : ''}
                </p>
                <p className="text-sm text-gray-700">
                  Habilitação {c.licence_ref} · veículo {c.vehicle_ref} · seguro {c.insurance_ref} ({untilText(c.insurance_until)}) · curso {c.training_ref} ·{' '}
                  {untilText(c.valid_until)}
                </p>
              </Editable>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
