import { useId, useState, type FormEvent } from 'react';
import { formatDateTime } from '../../admin/format';
import { useAction } from '../safety/state';
import { toAppError } from '../../../lib/errors';
import { formatDateBR, todayInSaoPaulo } from '../../../lib/timezone';
import { VEHICLES } from '../../../pages/mobilidade/driverLabels';
import { fleets, type FleetAccount, type FleetAssignment, type FleetBeneficiary, type FleetMember, type FleetVehicle } from '../../../services/rideFleets';
import { assignmentName, banner, BENEFICIARIES, beneficiaryName, card, field, hint, isOver, primary, secondary } from './shared';
import { categoryName, personName, toInstant } from './format';
import { confirmed } from './actions';
import { Confirm } from './Confirm';

export function VehicleForm({
  account,
  vehicle,
  today,
  refresh,
  onSaved,
}: {
  account: string;
  /** Present when renewing the documents of a vehicle the fleet already has. */
  vehicle?: FleetVehicle;
  today: string;
  refresh: () => void;
  /** The form may leave the page once the list is read again, so the caller keeps the notice. */
  onSaved: (notice: string) => void;
}) {
  const action = useAction(refresh);
  const [identifier, setIdentifier] = useState(vehicle?.vehicle_identifier ?? '');
  const [category, setCategory] = useState(vehicle?.category ?? 'compact');
  const [refs, setRefs] = useState({
    document: vehicle?.document_ref ?? '',
    insurance: vehicle?.insurance_ref ?? '',
    inspection: vehicle?.inspection_ref ?? '',
  });
  const [dates, setDates] = useState({
    document: vehicle?.vehicle_until.slice(0, 10) ?? '',
    insurance: vehicle?.insurance_until.slice(0, 10) ?? '',
    inspection: vehicle?.inspection_until.slice(0, 10) ?? '',
  });
  const input = {
    identifier: identifier.trim(),
    category,
    document: refs.document.trim(),
    insurance: refs.insurance.trim(),
    inspection: refs.inspection.trim(),
    vehicleUntil: dates.document,
    insuranceUntil: dates.insurance,
    inspectionUntil: dates.inspection,
  };
  const complete = Object.values(input).every(Boolean);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!complete) return;
    void action.run('vehicle:' + JSON.stringify(input), async () => {
      await fleets.saveVehicle(account, input);
      onSaved(
        vehicle
          ? 'Documentos salvos. Qualquer mudança de categoria, referência ou validade manda as cessões aprovadas deste veículo de volta para a revisão da operação.'
          : 'Veículo salvo. Agora você pode cedê-lo a um motorista da frota.',
      );
      return '';
    });
  }
  const documents = [
    { part: 'document', ref: 'Referência do documento do veículo', until: 'Documento válido até' },
    { part: 'insurance', ref: 'Referência da apólice de seguro', until: 'Seguro válido até' },
    { part: 'inspection', ref: 'Referência da revisão ou vistoria', until: 'Revisão válida até' },
  ] as const;
  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          Placa ou identificador do veículo
          <input
            className={field}
            required
            maxLength={40}
            readOnly={!!vehicle}
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
          />
        </label>
        <label className="block">
          Categoria
          <select className={field} value={category} onChange={(event) => setCategory(event.target.value)}>
            {Object.entries(VEHICLES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {documents.map((item) => (
          <div key={item.part} className="contents">
            <label className="block">
              {item.ref}
              <input
                className={field}
                required
                maxLength={160}
                value={refs[item.part]}
                onChange={(event) => setRefs({ ...refs, [item.part]: event.target.value })}
              />
            </label>
            <label className="block">
              {item.until}
              <input
                className={field}
                type="date"
                required
                min={today}
                max={String(Number(today.slice(0, 4)) + 10) + today.slice(4)}
                value={dates[item.part]}
                onChange={(event) => setDates({ ...dates, [item.part]: event.target.value })}
              />
            </label>
          </div>
        ))}
      </div>
      <p className={hint}>
        Use exatamente o mesmo identificador do cadastro do motorista na operação, com as mesmas letras maiúsculas e a
        mesma pontuação: se for diferente, o motorista não recebe ofertas. Informe só a referência de cada documento
        (número do protocolo ou da apólice), sem anexos e sem dados pessoais.
        {vehicle && ' Mudar qualquer dado manda as cessões aprovadas deste veículo de volta para a revisão.'}
      </p>
      <button type="submit" className={primary} disabled={action.busy || !complete}>
        {vehicle ? 'Salvar documentos' : 'Salvar veículo'}
      </button>
      {action.message}
    </form>
  );
}

function AssignForm({
  vehicle,
  drivers,
  now,
  onAssigned,
  refresh,
}: {
  vehicle: FleetVehicle;
  drivers: FleetMember[];
  /** When the page was read: the bounds of the period are shown against it, the database decides. */
  now: number;
  onAssigned: (notice: string) => void;
  refresh: () => void;
}) {
  const action = useAction(refresh);
  const [driver, setDriver] = useState(drivers[0]?.member_id ?? '');
  const [cession, setCession] = useState('');
  const [beneficiary, setBeneficiary] = useState<FleetBeneficiary>('driver');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const start = toInstant(from);
  const end = toInstant(until);
  const ordered = !!start && !!end && start < end;
  // The same bounds the database applies: no start older than a day, an end in the future, 13 months at most.
  const cap = start ? new Date(start) : null;
  cap?.setUTCMonth(cap.getUTCMonth() + 13);
  const bounded =
    ordered && !!cap && Date.parse(end) > now && Date.parse(start) >= now - 86_400_000 && Date.parse(end) <= cap.getTime();
  const valid = !!driver && !!cession.trim() && bounded;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || !start || !end) return;
    const reference = cession.trim();
    // A retry of the same cession reuses the key, so a lost answer never creates a second assignment.
    void action.run(JSON.stringify(['assign', vehicle.id, driver, reference, beneficiary, start, end]), async (key) => {
      try {
        await fleets.assign(vehicle.id, driver, reference, beneficiary, start, end, key);
      } catch (error) {
        // An overlapping cession of the vehicle or of the driver (in this or another fleet) is not a matter of time slots.
        if (toAppError(error).code !== 'slot_unavailable') throw error;
        return 'Este veículo ou este motorista já tem uma cessão em revisão ou aprovada neste período. Encerre a anterior ou escolha outro período.';
      }
      onAssigned(
        'Cessão enviada para revisão. O motorista só recebe ofertas com este veículo depois que a operação aprovar.',
      );
      return '';
    });
  }
  return (
    <form className="space-y-3 rounded-xl bg-gray-50 p-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          Motorista
          <select className={field} value={driver} onChange={(event) => setDriver(event.target.value)}>
            {drivers.map((member) => (
              <option key={member.member_id} value={member.member_id}>
                {personName(member.name)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          Referência do contrato de cessão
          <input
            className={field}
            required
            maxLength={160}
            value={cession}
            onChange={(event) => setCession(event.target.value)}
          />
        </label>
        <label className="block">
          Início da cessão (horário de São Paulo)
          <input
            className={field}
            type="datetime-local"
            required
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="block">
          Fim da cessão (horário de São Paulo)
          <input
            className={field}
            type="datetime-local"
            required
            min={from}
            value={until}
            onChange={(event) => setUntil(event.target.value)}
          />
        </label>
        <label className="block sm:col-span-2">
          Quem recebe pelas corridas, segundo o contrato
          <select
            className={field}
            value={beneficiary}
            onChange={(event) => setBeneficiary(event.target.value as FleetBeneficiary)}
          >
            {BENEFICIARIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className={hint}>
        Se o contrato indicar a frota, o financeiro precisa aprovar uma carteira e as evidências de recebimento antes
        de novas corridas. O compromisso guarda esse destino. Gorjetas e compromissos anteriores continuam com o motorista.
      </p>
      {from && until && !ordered && <p className="text-sm text-red-700">O fim da cessão precisa ser depois do início.</p>}
      {ordered && !bounded && (
        <p className="text-sm text-red-700">
          A cessão precisa terminar no futuro, começar no máximo um dia atrás e durar até 13 meses.
        </p>
      )}
      <button type="submit" className={primary} disabled={action.busy || !valid}>
        Enviar cessão para revisão
      </button>
      {action.message}
    </form>
  );
}

export function VehicleCard({
  account,
  vehicle,
  assignments,
  drivers,
  now,
  refresh,
}: {
  account: FleetAccount;
  vehicle: FleetVehicle;
  assignments: FleetAssignment[];
  drivers: FleetMember[];
  now: number;
  refresh: () => void;
}) {
  const action = useAction(refresh);
  const [open, setOpen] = useState<'assign' | 'documents' | null>(null);
  const [notice, setNotice] = useState('');
  const title = useId();
  const documents = [
    { name: 'Documento do veículo', ref: vehicle.document_ref, until: vehicle.vehicle_until },
    { name: 'Seguro', ref: vehicle.insurance_ref, until: vehicle.insurance_until },
    { name: 'Revisão ou vistoria', ref: vehicle.inspection_ref, until: vehicle.inspection_until },
  ].map((item) => ({ ...item, over: isOver(item.until, now) }));
  const overdue = documents.some((item) => item.over);
  const current = assignments.filter(
    (item) => (item.status === 'pending_review' || item.status === 'approved') && !isOver(item.until, now),
  );
  const earlier = assignments.filter((item) => !current.includes(item));
  const period = (item: FleetAssignment) => `${formatDateTime(item.from)} a ${formatDateTime(item.until)} (São Paulo)`;
  return (
    <article className={card} aria-labelledby={title}>
      <h3 id={title} className="font-semibold text-gray-900">
        {vehicle.vehicle_identifier} · {categoryName(vehicle.category)}
        {vehicle.status === 'retired' && ' · fora de uso'}
      </h3>
      <ul className="space-y-1 text-sm">
        {documents.map((item) => (
          <li key={item.name}>
            {item.name} · {item.ref} · válido até {formatDateBR(item.until)}
            {item.over && <strong className="ml-2 rounded-sm bg-red-100 px-2 py-0.5 text-xs text-red-800">Vencido</strong>}
          </li>
        ))}
      </ul>
      {overdue && (
        <p role="status" className={banner}>
          Há documento vencido. O motorista deste veículo não recebe novas ofertas até você atualizar os documentos e a
          operação revisar a cessão.
        </p>
      )}
      {current.length === 0 && <p>Nenhum motorista está com este veículo agora.</p>}
      {current.map((item) => (
        <div key={item.id} className="space-y-2 border-l-2 border-primary/30 pl-3">
          <p className="font-medium">
            {personName(item.driver_name)} · {assignmentName(item.status)}
          </p>
          <p className="text-sm">
            {period(item)} · Contrato {item.cession_ref} · Beneficiário contratado: {beneficiaryName(item.beneficiary)}
          </p>
          {item.status === 'pending_review' && (
            <p className={hint}>
              Enquanto a revisão não termina, o motorista não recebe ofertas com este veículo. A cessão já está na fila da
              operação: não é preciso avisar.
            </p>
          )}
          {item.status === 'approved' && Date.parse(item.from) > now && (
            <p className={hint}>Aprovada. O motorista recebe ofertas a partir do início do período.</p>
          )}
          <Confirm
            label={`Encerrar cessão de ${personName(item.driver_name)}`}
            confirmLabel="Confirmar encerramento"
            busy={action.busy}
            onConfirm={() =>
              confirmed(action, 'end:' + item.id, async (key) => {
                await fleets.endAssignment(item.id, key);
                return 'Cessão encerrada. As corridas já feitas continuam no resumo do mês.';
              })
            }
          >
            Encerrar a cessão de {vehicle.vehicle_identifier} a {personName(item.driver_name)}? O motorista deixa de receber
            ofertas com este veículo. Para ceder de novo, será preciso outra revisão da operação.
          </Confirm>
        </div>
      ))}
      {notice && <p role="status">{notice}</p>}
      {action.message}
      <div className="flex flex-wrap gap-3">
        {current.length === 0 && !overdue && drivers.length > 0 && (
          <button
            type="button"
            className={open === 'assign' ? secondary : primary}
            aria-expanded={open === 'assign'}
            onClick={() => setOpen(open === 'assign' ? null : 'assign')}
          >
            {open === 'assign' ? 'Fechar cessão' : 'Ceder a um motorista'}
          </button>
        )}
        <button
          type="button"
          className={overdue && open !== 'documents' ? primary : secondary}
          aria-expanded={open === 'documents'}
          onClick={() => setOpen(open === 'documents' ? null : 'documents')}
        >
          {open === 'documents' ? 'Fechar documentos' : 'Atualizar documentos'}
        </button>
      </div>
      {current.length === 0 && !overdue && drivers.length === 0 && (
        <p className={hint}>Convide um motorista para a frota, abaixo, antes de ceder este veículo.</p>
      )}
      {open === 'assign' && current.length === 0 && (
        <AssignForm
          vehicle={vehicle}
          drivers={drivers}
          now={now}
          refresh={refresh}
          onAssigned={(text) => {
            setNotice(text);
            setOpen(null);
          }}
        />
      )}
      {open === 'documents' && (
        <VehicleForm
          account={account.id}
          vehicle={vehicle}
          today={todayInSaoPaulo(new Date(now))}
          refresh={refresh}
          onSaved={(text) => {
            setNotice(text);
            setOpen(null);
          }}
        />
      )}
      {earlier.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm">Cessões anteriores ({earlier.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {earlier.map((item) => (
              <li key={item.id}>
                {personName(item.driver_name)} · {period(item)} ·{' '}
                {item.status === 'approved' || item.status === 'pending_review' ? 'Período encerrado' : assignmentName(item.status)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
