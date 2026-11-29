import { useId, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import { useModeAction, usePoll, whenSP } from '../../components/mobility/modes/modeState';
import { RentalContracts } from '../../components/mobility/modes/par608/RentalOperator';
import { FUEL_RULE, VEHICLE_CLASS } from '../../components/mobility/modes/par608/labels';
import { formatCents } from '../../lib/money';
import { rideRental, type RentalFuelRule, type RentalOffer, type RentalPartner, type RentalRegistry, type RentalVehicleClass } from '../../services/rideRental';
import { Enabled, FormButtons, Money, Num, Pick, Problem, Text, Until } from './rideRegistryUi';
import { centsToInput, LIVE_RULE, localTime, parseReaisToCents, untilDay, untilText, validPeriod, validityForSave } from './rideRegistryFormat';
import { Choice, LocalTime, Percent, RegistryList } from './rideModeRegistryUi';

type Props<T> = { item?: T; data: RentalRegistry; reload: () => void; close: () => void };
function PartnerForm({ item, reload, close }: Props<RentalPartner>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [name, setName] = useState(item?.name ?? ''), [contract, setContract] = useState(item?.contract_ref ?? '');
  const [coverage, setCoverage] = useState(item?.coverage_ref ?? ''), [channel, setChannel] = useState(item?.damage_channel ?? '');
  const [commission, setCommission] = useState(centsToInput(item?.commission_bps ?? 0));
  const [until, setUntil] = useState(untilDay(item?.valid_until ?? null)), [enabled, setEnabled] = useState(item?.enabled ?? false);
  const [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = validityForSave(until, item?.valid_until), bps = parseReaisToCents(commission);
    if (!validUntil || bps == null || bps < 0 || bps > 3000) return setProblem('Informe a validade e uma comissão de 0% a 30%.');
    const input = { name: name.trim(), contract_ref: contract.trim(), coverage_ref: coverage.trim(), damage_channel: channel.trim(), commission_bps: bps, valid_until: validUntil, enabled };
    setProblem('');
    void action.run('rental-partner:' + JSON.stringify(input), async (key) => { const recordId = savedId ?? key; await rideRental.savePartner({ id: recordId, ...input }); setSavedId(recordId); return 'Locadora salva.'; });
  }
  return <form aria-label="Cadastro de locadora" className="space-y-3" onSubmit={submit}>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Text id={id + '-name'} label="Nome da locadora" value={name} onChange={setName} max={80} />
      <Text id={id + '-contract'} label="Referência do contrato da locadora" value={contract} onChange={setContract} />
      <Text id={id + '-coverage'} label="Referência da cobertura da locadora" value={coverage} onChange={setCoverage} />
      <Text id={id + '-channel'} label="Canal de atendimento para avarias" value={channel} onChange={setChannel} />
      <Percent label="Comissão contratada (%)" value={commission} onChange={setCommission} />
      <Until id={id + '-until'} value={until} onChange={setUntil} />
      <Enabled id={id + '-enabled'} label="Locadora habilitada no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar locadora" cancel={close} />{action.message}
  </form>;
}

function OfferForm({ item, data, reload, close }: Props<RentalOffer>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [partner, setPartner] = useState(item?.partner_id ?? '');
  const [vehicle, setVehicle] = useState<RentalVehicleClass>(item?.vehicle_class ?? 'sedan');
  const [pickup, setPickup] = useState(item?.pickup_area ?? ''), [returnArea, setReturnArea] = useState(item?.return_area ?? '');
  const [start, setStart] = useState(localTime(item?.starts_at)), [end, setEnd] = useState(localTime(item?.ends_at));
  const [years, setYears] = useState(String(item?.min_licence_years ?? 2)), [units, setUnits] = useState(String(item?.units ?? 1));
  const [price, setPrice] = useState(centsToInput(item?.price_cents ?? 0)), [deposit, setDeposit] = useState(centsToInput(item?.deposit_cents ?? 0));
  const [fuel, setFuel] = useState<RentalFuelRule>(item?.fuel_rule ?? 'full_to_full'), [coverage, setCoverage] = useState(item?.coverage ?? '');
  const [enabled, setEnabled] = useState(item?.enabled ?? false), [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const period = validPeriod(start, end), cents = parseReaisToCents(price), held = parseReaisToCents(deposit);
    if (!partner || !pickup || !returnArea || !period || cents == null || cents <= 0 || held == null || held < 0)
      return setProblem('Confira locadora, áreas, período futuro, preço e caução.');
    const input = { partner, vehicle_class: vehicle, pickup, return_area: returnArea,
      starts_at: item && start === localTime(item.starts_at) ? item.starts_at : period.from,
      ends_at: item && end === localTime(item.ends_at) ? item.ends_at : period.until,
      min_licence_years: Number(years), price_cents: cents, deposit_cents: held, fuel_rule: fuel, coverage: coverage.trim(), units: Number(units), enabled };
    setProblem('');
    void action.run('rental-offer:' + JSON.stringify(input), async (key) => { const recordId = savedId ?? key; await rideRental.saveOffer({ id: recordId, ...input }); setSavedId(recordId); return 'Oferta de locação salva.'; });
  }
  return <form aria-label="Cadastro de oferta de locação" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">Período futuro de 1 hora a 30 dias, com início em até 180 dias. Depois de uma reserva, a oferta mantém locadora e período; os termos de reservas anteriores permanecem os contratados.</p>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Choice label="Locadora da oferta" value={partner} onChange={setPartner} options={data.partners.map((p) => ({ value: p.id, label: p.name }))} />
      <Choice label="Classe do veículo da oferta" value={vehicle} onChange={(v) => setVehicle(v as RentalVehicleClass)} options={Object.entries(VEHICLE_CLASS).map(([value, label]) => ({ value, label }))} />
      <Pick id={id + '-pickup'} label="Área de retirada da oferta" value={pickup} onChange={setPickup} options={data.areas} />
      <Pick id={id + '-return'} label="Área de devolução da oferta" value={returnArea} onChange={setReturnArea} options={data.areas} />
      <LocalTime label="Início da oferta (São Paulo)" value={start} onChange={setStart} />
      <LocalTime label="Fim da oferta (São Paulo)" value={end} onChange={setEnd} />
      <Num id={id + '-years'} label="Tempo mínimo de habilitação (anos)" value={years} onChange={setYears} min={0} max={20} />
      <Num id={id + '-units'} label="Veículos disponíveis na oferta" value={units} onChange={setUnits} min={1} max={50} />
      <Money id={id + '-price'} label="Preço da oferta (R$)" value={price} onChange={setPrice} />
      <Money id={id + '-deposit'} label="Caução da oferta (R$)" value={deposit} onChange={setDeposit} />
      <Choice label="Regra de combustível da oferta" value={fuel} onChange={(v) => setFuel(v as RentalFuelRule)} options={Object.entries(FUEL_RULE).map(([value, label]) => ({ value, label }))} />
      <Text id={id + '-coverage'} label="Cobertura incluída na oferta" value={coverage} onChange={setCoverage} max={200} />
      <Enabled id={id + '-enabled'} label="Oferta habilitada no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar oferta de locação" cancel={close} />{action.message}
  </form>;
}

export default function RideModeRental() {
  const { data, loading, error, reload: reloadRegistry } = usePoll(rideRental.registry, 'registry-rental');
  const [params] = useSearchParams();
  const reviewId = params.get('registro');
  const review = usePoll(() => reviewId ? rideRental.adminBooking(reviewId) : Promise.resolve(null),
    'registry-rental-review:' + reviewId, 30_000, !!reviewId);
  const reload = () => { reloadRegistry(); review.reload(); };
  // A review may refer to a contract older than the bounded registry list. Its
  // own authenticated read also prevents a cached list from masking a refusal.
  const bookings = (data?.bookings ?? []).filter((b) => b.id !== reviewId);
  if (reviewId && review.data && !review.error) bookings.unshift(review.data);
  return <section className="space-y-5" aria-label="Locadoras, ofertas e contratos">
    <p className="text-sm">Locação sem motorista: cadastros e acompanhamento dos contratos. {LIVE_RULE}</p>
    {data?.simulation && <p className="text-sm text-amber-900">Ensaio com dados fictícios. Os valores são registrados sem cobrança ou repasse.</p>}
    {loading && <p role="status">Consultando locadoras…</p>}<ErrorAlert error={error} />
    {data && <>
      {reviewId && <>
        {review.loading && <p role="status">Consultando o contrato encaminhado…</p>}
        <ErrorAlert error={review.error} />
        <RentalContracts key={reviewId} bookings={bookings} reload={reload} reviewId={reviewId} reviewLoading={review.loading} />
      </>}
      <RegistryList title="Locadoras" add="Cadastrar locadora" items={data.partners} identify={(p) => p.id} label={(p) => p.name}
        summary={(p) => <p className="text-sm">{p.enabled ? 'Habilitada' : 'Desabilitada'} · contrato {p.contract_ref} · cobertura {p.coverage_ref} · comissão {(p.commission_bps / 100).toLocaleString('pt-BR')}% · {untilText(p.valid_until)}</p>}
        form={(item, close) => <PartnerForm item={item} data={data} reload={reload} close={close} />} />
      <RegistryList title="Ofertas de locação" add="Cadastrar oferta de locação" items={data.offers} identify={(o) => o.id} label={(o) => `${o.partner_name} · ${VEHICLE_CLASS[o.vehicle_class]} · ${whenSP(o.starts_at)}`}
        summary={(o) => <p className="text-sm">{o.enabled ? 'Habilitada' : 'Desabilitada'} · {o.pickup_area} → {o.return_area} · até {whenSP(o.ends_at)} · {formatCents(o.price_cents)} · caução {formatCents(o.deposit_cents)} · {o.units_left}/{o.units} veículos livres</p>}
        form={(item, close) => <OfferForm item={item} data={data} reload={reload} close={close} />} />
      {!reviewId && <RentalContracts bookings={data.bookings} reload={reload} />}
    </>}
  </section>;
}
