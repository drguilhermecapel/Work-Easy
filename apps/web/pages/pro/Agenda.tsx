import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Scale } from 'lucide-react';
import OccupationOptions from '../../components/catalog/OccupationOptions';
import { findOccupation } from '../../catalog';
import { loadPublicSettings } from '../../config/features';
import { AppError } from '../../lib/errors';
import { lazyPiece } from '../../lib/lazyPiece';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { usePolling } from '../../lib/usePolling';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { pedidos as textos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import SimpleEmpty from '../../components/ui/EmptyState';
import { simpleScope } from '../../components/ui/simpleScope';
import { getMyReceiving } from '../../services/proBilling';
import { listMyPayments, type PaymentRow } from '../../services/charges';
import { getPolicies, listMyOccupations } from '../../services/providers';
import {
  addAvailability,
  addTimeOff,
  createOwnBooking,
  FINISHED_STATUSES,
  hasCalendarConflict,
  listAvailability,
  listMyBookings,
  listRatingAllowedSlugs,
  listTimeOff,
  REPEAT_INTERVALS,
  recurringBookingOptions,
  removeAvailability,
  removeTimeOff,
  transitionBooking,
  type BookingStatus,
  type BookingView,
  type RepeatInterval,
} from '../../services/proAgenda';
import { listClientConfirmed } from '../../services/bookings';
import { listTeamAgenda } from '../../services/teamShifts';
import { listClients } from '../../services/proClients';
import { WEEKDAY_LABELS, formatDaysBR, formatPeriodBR, parseReaisToCents, periodForDuration, toPeriod } from '../../services/proFormat';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { formatDuration } from '../../components/cliente/format';
import ProPage from '../../components/pro/ProPage';
import AcceptBooking from '../../components/pro/AcceptBooking';
import AvailabilityPresets from '../../components/pro/AvailabilityPresets';
import BeforeApproval from '../../components/pro/BeforeApproval';
import FocusedStatus from '../../components/ui/FocusedStatus';
import { simpleSecondaryButton } from '../../components/ui/classes';
import JobCard from '../../components/pro/JobCard';
import { ENDED, isOpen, mainJob } from '../../components/pro/jobs';
import MoreOptions from '../../components/pro/MoreOptions';
import { useJobMoves } from '../../components/pro/useJobMoves';
import { WEEK_ORDER } from '../../components/pro/weekSummary';
import { waitsForPayment } from '../../components/pro/paymentGate';
import { canReceive } from '../../components/pro/receivingAccount';
import ReceivingNotice from '../../components/pro/ReceivingNotice';
import { useProvider } from '../../components/pro/proContext';
import ReviewRequest from '../../components/pro/ReviewRequest';
import RescheduleBooking from '../../components/pro/RescheduleBooking';
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_STYLES } from '../../components/pro/labels';
import { Badge, Card, ConfirmButton, EmptyState, Field, SectionTitle } from '../../components/pro/ui';
import { inputClass, linkClass, primaryButton, secondaryButton } from '../../components/pro/styles';

// It brings the code of the rides, which are closed for most people: loaded only when it is offered
const BookingTravelEstimate = lazyPiece(() => import('../../components/pro/BookingTravelEstimate'));

/** Same statuses the database accepts for a review (check_review): the money was received, confirmed or released. */
const PAID_IN_APP: PaymentRow['status'][] = ['received', 'confirmed', 'released'];

/**
 * Finished jobs the client can review: they came through the platform, were paid in the app or, paid directly, confirmed
 * by the client (DD245), and the occupation's policy allows public ratings (regulated professions that may not be ranked
 * are not nudged to ask for reviews). `payments` null: they could not be read, so nothing is offered.
 */
const reviewableBookings = async (bookings: BookingView[], payments: PaymentRow[] | null): Promise<Set<string>> => {
  if (!payments) return new Set();
  const paid = new Set(payments.filter(item => PAID_IN_APP.includes(item.status)).map(item => item.booking_id));
  const blocked = new Set(payments.filter(item => item.status === 'held' || item.status === 'refunded').map(item => item.booking_id));
  const finished = bookings.filter(
    item => item.origin === 'platform' && item.client_id !== null && FINISHED_STATUSES.includes(item.status),
  );
  const confirmed = await listClientConfirmed(
    finished.filter(item => item.status === 'released' && !paid.has(item.id) && !blocked.has(item.id)),
  ).catch(() => new Set<string>());
  const candidates = finished.filter(item => paid.has(item.id) || confirmed.has(item.id));
  const allowed = await listRatingAllowedSlugs(candidates.map(item => item.occupation_slug));
  return new Set(candidates.filter(item => allowed.has(item.occupation_slug)).map(item => item.id));
};

const load = async (providerId: string) => {
  const [bookings, availability, timeOff, clients, occupations, settings, payments, shifts, receives] = await Promise.all([
    listMyBookings(providerId),
    listAvailability(providerId),
    listTimeOff(providerId),
    listClients(providerId),
    listMyOccupations(providerId),
    loadPublicSettings(),
    // Only tells which jobs were paid in the app: when it fails no review link is offered
    listMyPayments(providerId).catch(() => null),
    listTeamAgenda().catch(() => null),
    // Without a receiving account the client cannot pay in the app; not knowing counts as having one
    getMyReceiving(providerId).then(canReceive).catch(() => true),
  ]);
  const policies = await getPolicies(occupations.map(item => item.occupation_slug));
  const reviewable = await reviewableBookings(bookings, payments);
  const chargedBookings = new Set((payments ?? []).map(item => item.booking_id));
  // Keep holds separate from editable time off. The server also checks both on every write.
  const unavailable = [...timeOff, ...(shifts ?? [])];
  return { bookings, availability, shifts, unavailable, timeOff, clients, occupations, policies, settings, reviewable, chargedBookings, receives, now: Date.now(), today: todayInSaoPaulo() };
};

type Data = Awaited<ReturnType<typeof load>>;

// ---- Labor rule notice ----------------------------------------------------------

const LaborLockNotice: React.FC<{ data: Data }> = ({ data }) => {
  const { isNew } = useJourney('trabalho');
  const locked = data.occupations.filter(item => data.policies[item.occupation_slug]?.laborLock);
  if (locked.length === 0) return null;
  const limit = data.settings.laborLockDaysPerWeek;
  const names = locked.map(item => findOccupation(item.occupation_slug)?.name ?? item.occupation_slug).join(', ');
  return (
    <section role="note" aria-labelledby="agenda-trava" className="bg-amber-50 border border-amber-100 rounded-2xl p-4 text-sm text-gray-700 space-y-1">
      <h2 id="agenda-trava" className="flex items-center gap-2 font-semibold text-gray-800">
        <Scale size={16} className="text-amber-700" aria-hidden="true" /> Limite de {limit} dias por semana com o mesmo cliente
      </h2>
      <p>
        {isNew ? simples.agenda.limite(names) : (
          <>
            {names}: a lei pode tratar o trabalho doméstico em mais de {limit} dias por semana para esta família como relação de emprego (LC 150/2015).
            Por isso o WorkEasy não deixa marcar mais de {limit} dias diferentes na mesma semana (de segunda a domingo) com o mesmo cliente.
            Atendimentos cancelados não contam. Quando o limite é atingido, a tela avisa e o atendimento não é criado.
          </>
        )}
      </p>
    </section>
  );
};

// ---- Weekly availability ----------------------------------------------------------

const AvailabilitySection: React.FC<{ providerId: string; data: Data; onChanged: () => void }> = ({ providerId, data, onChanged }) => {
  const { isNew } = useJourney('trabalho');
  const [weekday, setWeekday] = useState('1');
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('18:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addAvailability({ providerId, weekday: Number(weekday), start, end });
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    try {
      await removeAvailability(id);
      onChanged();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Card as="section">
      <SectionTitle id="agenda-disponibilidade">Horários da semana</SectionTitle>
      {/* The card of the simple agenda, around this editor, already says what the hours are for */}
      <p className="text-sm text-gray-600 mb-3">
        {isNew ? simples.horarios.fuso : 'Os dias e horários em que você atende, no horário de Brasília. Os clientes só marcam dentro deles.'}
      </p>
      {data.availability.length === 0 ? (
        !isNew && <p className="text-sm text-gray-500 mb-3">Você ainda não definiu horários.</p>
      ) : (
        <ul className="mb-4 divide-y divide-gray-50">
          {WEEK_ORDER.map(day => {
            const windows = data.availability.filter(item => item.weekday === day);
            if (windows.length === 0) return null;
            return (
              <li key={day} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="w-32 font-medium text-gray-800">{WEEKDAY_LABELS[day]}</span>
                {windows.map(item => (
                  <span key={item.id} className="inline-flex items-center gap-2 bg-gray-50 rounded-lg px-2 py-1">
                    {item.start_time} às {item.end_time}
                    <button
                      type="button"
                      className="text-xs text-red-700 underline"
                      onClick={() => remove(item.id)}
                      aria-label={`Remover ${WEEKDAY_LABELS[day]}, ${item.start_time} às ${item.end_time}`}
                    >
                      remover
                    </button>
                  </span>
                ))}
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end" noValidate aria-label="Adicionar horário">
        <Field id="disp-dia" label="Dia da semana" className="col-span-2 sm:col-span-1">
          <select id="disp-dia" className={inputClass} value={weekday} onChange={e => setWeekday(e.target.value)}>
            {WEEK_ORDER.map(day => (
              <option key={day} value={day}>
                {WEEKDAY_LABELS[day]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="disp-inicio" label="Das">
          <input id="disp-inicio" type="time" className={inputClass} value={start} onChange={e => setStart(e.target.value)} />
        </Field>
        <Field id="disp-fim" label="Até">
          <input id="disp-fim" type="time" className={inputClass} value={end} onChange={e => setEnd(e.target.value)} />
        </Field>
        <button type="submit" className={`${secondaryButton} col-span-2 sm:col-span-1`} disabled={busy}>
          Adicionar horário
        </button>
      </form>
      <ErrorAlert error={error} className="mt-3" />
    </Card>
  );
};

// ---- Time off -----------------------------------------------------------------------

const TimeOffSection: React.FC<{ providerId: string; data: Data; onChanged: () => void }> = ({ providerId, data, onChanged }) => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { isNew } = useJourney('trabalho');

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setAdded(false);
    setError(null);
    try {
      await addTimeOff({ providerId, fromDay: from, toDay: to || from });
      setAdded(true);
      setFrom('');
      setTo('');
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    setAdded(false);
    try {
      await removeTimeOff(id);
      onChanged();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Card as="section">
      <SectionTitle id="agenda-folgas">Folgas</SectionTitle>
      <p className="text-sm text-gray-600 mb-3">Dias em que você não atende. Nesses dias ninguém consegue marcar horário com você.</p>
      {isNew && added && <FocusedStatus className="mb-3">{simples.agenda.folgaMarcada}</FocusedStatus>}
      {data.timeOff.length === 0 ? (
        <p className="text-sm text-gray-500 mb-3">Nenhuma folga marcada.</p>
      ) : (
        <ul className="mb-4 space-y-2">
          {data.timeOff.map(item => (
            <li key={item.id} className="flex items-center gap-3 text-sm">
              <span>{formatDaysBR(item.period)}</span>
              <button type="button" className="text-xs text-red-700 underline" onClick={() => remove(item.id)} aria-label={`Remover folga de ${formatDaysBR(item.period)}`}>
                remover
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-start" noValidate aria-label="Adicionar folga">
        <Field id="folga-de" label="Primeiro dia">
          <input id="folga-de" type="date" min={data.today} className={inputClass} value={from} onChange={e => setFrom(e.target.value)} />
        </Field>
        <Field id="folga-ate" label="Último dia" hint={isNew ? simples.agenda.umDia : 'Vazio = só o primeiro dia.'}>
          <input id="folga-ate" type="date" min={from || data.today} className={inputClass} value={to} onChange={e => setTo(e.target.value)} />
        </Field>
        <button type="submit" className={`${secondaryButton} col-span-2 sm:col-span-1 sm:mt-7`} disabled={busy}>
          Adicionar folga
        </button>
      </form>
      <ErrorAlert error={error} className="mt-3" />
    </Card>
  );
};

// ---- New own booking ----------------------------------------------------------------

const NewBookingSection: React.FC<{ data: Data; initialClient: string; loading: boolean; onCreated: () => void }> = ({ data, initialClient, loading, onCreated }) => {
  const { isNew } = useJourney('trabalho');
  const { provider } = useProvider();
  // create_own_booking only takes a work already approved
  const approvedWorks = data.occupations.filter(item => item.approved && item.registry_status !== 'rejected');
  const works = isNew && approvedWorks.length > 0 ? approvedWorks : data.occupations;
  // create_own_booking only takes CRM entries the provider brought (origin 'own'); the others came by the platform
  const ownClients = data.clients.filter(client => client.origin === 'own');
  const knownClient = ownClients.some(client => client.id === initialClient) ? initialClient : '';
  const [client, setClient] = useState(knownClient);
  const [occupation, setOccupation] = useState((works.find(item => item.is_primary) ?? works[0])?.occupation_slug ?? '');
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [referenceId, setReferenceId] = useState('');
  const [repeatInterval, setRepeatInterval] = useState<RepeatInterval | null>(null);
  const [repeatConfirmed, setRepeatConfirmed] = useState(false);
  const repeatable = provider.status === 'approved' ? data.bookings.filter(booking =>
    booking.origin === 'own' && FINISHED_STATUSES.includes(booking.status) &&
    ownClients.some(item => item.id === booking.provider_client_id) &&
    data.occupations.some(item => item.approved && item.registry_status !== 'rejected' && item.occupation_slug === booking.occupation_slug),
  ).slice(-20).reverse() : [];
  const reference = repeatable.find(booking => booking.id === referenceId);
  const repeating = Boolean(reference && repeatInterval);
  const repeatOptions = reference && repeatInterval
    ? recurringBookingOptions(reference.period, repeatInterval, new Date(), { ...data, timeOff: data.unavailable })
    : [];
  const previousMinutes = reference ? (reference.period.end.getTime() - reference.period.start.getTime()) / 60_000 : 0;
  const suggestion = periodForDuration(day, start, previousMinutes);
  const conflicts = suggestion && hasCalendarConflict(data.bookings, data.unavailable, suggestion.period);

  const changeReference = (id: string) => {
    setReferenceId(id);
    setRepeatInterval(null);
    setRepeatConfirmed(false);
  };

  const pickReference = (id: string) => {
    changeReference(id);
    const booking = repeatable.find(item => item.id === id);
    if (!booking?.provider_client_id) return;
    setClient(booking.provider_client_id);
    setOccupation(booking.occupation_slug);
    setEnd('');
    setPrice('');
    setNotes('');
    setCreated(false);
    setError(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || (repeating && (!repeatConfirmed || loading))) return;
    setBusy(true);
    setError(null);
    setCreated(false);
    try {
      if (isNew && (!day || !start || !end)) throw new AppError('invalid_input', { message: simples.agenda.faltaHora });
      const priceCents = parseReaisToCents(price);
      if (priceCents === null) throw new AppError('invalid_input', { message: 'Informe o valor combinado em reais, por exemplo 150,00.' });
      if (repeating && toPeriod(day, start, end).start.getTime() <= Date.now()) {
        throw new AppError('invalid_input', { message: 'Escolha um horário futuro para a próxima visita.' });
      }
      await createOwnBooking({ providerClientId: client, occupationSlug: occupation, day, start, end, priceCents, notes });
      setCreated(true);
      setDay('');
      setStart('');
      setEnd('');
      setPrice('');
      setNotes('');
      if (repeating) setRepeatConfirmed(false);
      else changeReference('');
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  // The database refuses it until the approval: said before the form, not after it is filled in
  if (isNew && provider.status !== 'approved') return <BeforeApproval status={provider.status} screen="agenda" />;
  return (
    <Card as="section">
      <SectionTitle id="agenda-novo">{isNew ? simples.agenda.marcarTitulo : 'Novo atendimento com cliente seu'}</SectionTitle>
      {ownClients.length === 0 ? (
        <p className="text-sm text-gray-600">
          Para marcar um atendimento, primeiro cadastre um cliente seu em{' '}
          <Link to="/pro/clientes" className={linkClass}>Clientes</Link>.
          {data.clients.length > 0 && ' Quem chegou pelo WorkEasy é atendido pelos pedidos, não por aqui.'}
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate aria-label="Novo atendimento">
          <p className="text-sm text-gray-600">
            {isNew ? simples.agenda.marcarTexto
              : 'Atendimento com cliente que você trouxe: não tem comissão. O horário vale para a sua agenda e o limite semanal do trabalho doméstico também vale aqui.'}
          </p>
          {repeatable.length > 0 && (
            <Field id="atd-referencia" label="Atendimento anterior (opcional)" hint="Reaproveite o cliente e a ocupação. Combine o dia, o horário e o valor do novo atendimento.">
              <select id="atd-referencia" className={inputClass} value={reference?.id ?? ''} disabled={busy} onChange={event => pickReference(event.target.value)}>
                <option value="">Sem referência</option>
                {repeatable.map(booking => (
                  <option key={booking.id} value={booking.id}>
                    {booking.clientName ?? 'Cliente'} · {findOccupation(booking.occupation_slug)?.name ?? booking.occupation_slug} · {formatPeriodBR(booking.period)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {reference && (
            <>
              <Field id="atd-periodicidade" label="Intervalo entre visitas (opcional)" hint="Escolha uma data para preencher o formulário. Cada atendimento é confirmado separadamente.">
                <select
                  id="atd-periodicidade"
                  className={inputClass}
                  value={repeatInterval ?? ''}
                  disabled={busy}
                  onChange={event => {
                    setRepeatInterval(REPEAT_INTERVALS.find(item => String(item.days) === event.target.value)?.days ?? null);
                    setRepeatConfirmed(false);
                  }}
                >
                  <option value="">Definir a data manualmente</option>
                  {REPEAT_INTERVALS.map(item => <option key={item.days} value={item.days}>{item.label}</option>)}
                </select>
              </Field>
              {repeating && repeatOptions.length === 0 && (
                <p className="text-sm text-gray-600">Preencha os horários manualmente quando a duração anterior não couber nos horários sugeridos.</p>
              )}
              {repeatOptions.length > 0 && (
                <ul className="space-y-2" aria-label="Próximos horários sugeridos">
                  {repeatOptions.map(option => (
                    <li key={option.day} className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={`${secondaryButton} aria-pressed:border-primary aria-pressed:bg-primary/5`}
                        aria-pressed={day === option.day && start === option.start && end === option.end}
                        disabled={busy || loading || Boolean(option.unavailable)}
                        onClick={() => {
                          setDay(option.day);
                          setStart(option.start);
                          setEnd(option.end);
                          setRepeatConfirmed(false);
                          setCreated(false);
                          setError(null);
                        }}
                      >
                        {formatPeriodBR(option.period)}
                      </button>
                      {option.unavailable && <span className="text-sm text-gray-600">{option.unavailable}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id="atd-cliente" label="Cliente">
              <select id="atd-cliente" className={inputClass} disabled={busy} value={client} onChange={event => { setClient(event.target.value); changeReference(''); }}>
                <option value="">Escolha…</option>
                {ownClients.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="atd-ocupacao" label={isNew ? simples.agenda.oQue : 'Ocupação'}>
              <select id="atd-ocupacao" className={inputClass} disabled={busy} value={occupation} onChange={event => { setOccupation(event.target.value); changeReference(''); }}>
                <OccupationOptions occupations={works.map(item => item.occupation_slug)} />
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field id="atd-dia" label="Dia">
              <input id="atd-dia" type="date" min={data.today} className={inputClass} disabled={busy} value={day} onChange={event => { setDay(event.target.value); setRepeatConfirmed(false); }} />
            </Field>
            <Field id="atd-inicio" label={isNew ? simples.agenda.das : 'Início'}>
              <input id="atd-inicio" type="time" className={inputClass} disabled={busy} value={start} onChange={event => { setStart(event.target.value); setRepeatConfirmed(false); }} />
            </Field>
            <Field id="atd-fim" label={isNew ? simples.agenda.ate : 'Término'}>
              <input id="atd-fim" type="time" className={inputClass} disabled={busy} value={end} onChange={event => { setEnd(event.target.value); setRepeatConfirmed(false); }} />
            </Field>
            <Field id="atd-valor" label="Valor combinado (R$)">
              <input id="atd-valor" className={inputClass} inputMode="decimal" placeholder="150,00" disabled={busy} value={price} onChange={event => { setPrice(event.target.value); setRepeatConfirmed(false); }} />
            </Field>
          </div>
          {previousMinutes > 0 && Number.isInteger(previousMinutes) && (
            <div className="space-y-1">
              <button type="button" className={secondaryButton} disabled={busy || !suggestion || conflicts === true} onClick={() => {
                if (suggestion) {
                  setEnd(suggestion.endTime);
                  setRepeatConfirmed(false);
                }
              }}>
                Usar duração anterior de {formatDuration(previousMinutes)}
              </button>
              {!suggestion && <p className="text-sm text-gray-600">Para usar essa duração, escolha um dia e um horário de início. O término precisa cair no mesmo dia.</p>}
              {conflicts && <p role="status" className="text-sm text-amber-800">O horário sugerido conflita com um atendimento ou uma folga na agenda. Escolha outro início ou ajuste o término manualmente.</p>}
            </div>
          )}
          <Field id="atd-notas" label="Observações (opcional)">
            <textarea id="atd-notas" className={inputClass} rows={2} maxLength={1000} disabled={busy} value={notes} onChange={event => { setNotes(event.target.value); setRepeatConfirmed(false); }} />
          </Field>
          {repeating && (
            <label className="flex gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={repeatConfirmed} disabled={busy} onChange={event => setRepeatConfirmed(event.target.checked)} />
              O cliente confirmou esta visita.
            </label>
          )}
          <p className="text-xs text-gray-500">Horário de Brasília.</p>
          <ErrorAlert error={error} />
          {created && (isNew ? <FocusedStatus>{simples.agenda.marcado}</FocusedStatus> : <p role="status" className="text-sm text-green-700">Atendimento criado.</p>)}
          <button type="submit" className={primaryButton} disabled={busy || (repeating && (!repeatConfirmed || loading))}>
            {isNew ? (busy ? simples.agenda.marcando : simples.agenda.marcar) : busy ? 'Criando…' : 'Criar atendimento'}
          </button>
        </form>
      )}
    </Card>
  );
};

// ---- Bookings -----------------------------------------------------------------------

const BookingActions: React.FC<{ booking: BookingView; receives: boolean; onMove: (to: BookingStatus, reason?: string) => Promise<void> }> = ({ booking, receives, onMove }) => {
  const { status } = booking;
  const { isNew } = useJourney('trabalho');
  const waiting = isNew && waitsForPayment(booking, receives);
  const chargeable = booking.origin === 'own' && (status === 'accepted' || status === 'in_progress' || status === 'completed');
  return (
    <div className="flex flex-wrap items-center gap-2 mt-2">
      {status === 'requested' && (
        <AcceptBooking booking={booking} className={primaryButton} onAccept={() => onMove('accepted')}>
          Aceitar
        </AcceptBooking>
      )}
      {waiting && <p className="w-full text-base text-gray-700">{textos.esperaPagamento}</p>}
      {!waiting && (status === 'accepted' || status === 'paid') && (
        <button type="button" className={primaryButton} onClick={() => onMove('in_progress')}>
          {isNew ? textos.comecar : 'Iniciar'}
        </button>
      )}
      {status === 'in_progress' && (
        <button type="button" className={primaryButton} onClick={() => onMove('completed')}>
          Concluir
        </button>
      )}
      {(status === 'requested' || status === 'accepted') && (
        <ConfirmButton
          label={status === 'requested' ? 'Recusar' : 'Cancelar atendimento'}
          question={status === 'requested' ? 'Recusar este pedido?' : 'Cancelar este atendimento?'}
          confirmLabel="Sim"
          onConfirm={() => onMove('canceled')}
        />
      )}
      {chargeable && (
        <Link to={`/pro/cobrancas?atendimento=${booking.id}`} className={`${linkClass} inline-flex min-h-11 items-center text-sm`}>
          Cobrar
        </Link>
      )}
    </div>
  );
};

const BookingItem: React.FC<{
  booking: BookingView;
  receives: boolean;
  reviewable: boolean;
  onMove: (id: string, to: BookingStatus, reason?: string) => Promise<void>;
  children?: React.ReactNode;
}> = ({ booking, receives, reviewable, onMove, children }) => {
  const { isNew } = useJourney('trabalho');
  const net = formatCents(booking.price_cents - booking.platform_fee_cents);
  return (
    <Card as="li">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <span className="font-semibold text-gray-900">{formatPeriodBR(booking.period)}</span>
        <Badge className={BOOKING_STATUS_STYLES[booking.status]}>{(isNew ? simples.trabalho.situacao : BOOKING_STATUS_LABELS)[booking.status]}</Badge>
        <Badge className="bg-gray-100 text-gray-700">{booking.origin === 'own' ? 'Cliente seu' : 'Pelo WorkEasy'}</Badge>
      </div>
      <p className="text-sm text-gray-700">
        {booking.clientName ?? 'Cliente'} · {findOccupation(booking.occupation_slug)?.name ?? booking.occupation_slug} · {formatCents(booking.price_cents)}
      </p>
      {booking.platform_fee_cents > 0 && booking.status !== 'canceled' && (
        <p className="mt-1 text-sm text-gray-700">
          {isNew ? textos.recebe(net) : `Comissão de ${formatCents(booking.platform_fee_cents)} · Repasse de ${net}`}
        </p>
      )}
      {booking.notes && <p className="text-sm text-gray-500 mt-1 break-words">{booking.notes}</p>}
      <BookingActions booking={booking} receives={receives} onMove={(to, reason) => onMove(booking.id, to, reason)} />
      {reviewable && <ReviewRequest bookingId={booking.id} clientName={booking.clientName} />}
      {isNew && <Link to={`/atendimentos/${booking.id}`} className={`${linkClass} inline-flex min-h-11 items-center`}>{simples.agenda.ver}</Link>}
      {children}
    </Card>
  );
};

interface BookingsProps {
  data: Data;
  onMove: (id: string, to: BookingStatus, reason?: string) => Promise<void>;
  onRescheduled: () => void;
}

/**
 * The trip and the new time of one upcoming booking, when each applies; null when there is nothing to offer. The simple
 * agenda offers the trip only while the rides are open: closed, the page behind it can only say no.
 */
const useBookingTools = ({ data, onRescheduled, rides = true }: Omit<BookingsProps, 'onMove'> & { rides?: boolean }) => {
  const { provider } = useProvider();
  const approved = provider.status === 'approved';
  return (item: BookingView): React.ReactNode => {
    const travel = rides && approved && item.origin === 'platform' && (item.status === 'accepted' || item.status === 'paid' || item.status === 'in_progress');
    const reschedule =
      approved && item.origin === 'own' && item.period.start.getTime() > data.now &&
      (item.status === 'accepted' || item.status === 'paid') &&
      data.clients.some(client => client.id === item.provider_client_id && client.origin === 'own');
    if (travel) return <Suspense key={item.period.start.getTime()} fallback={null}><BookingTravelEstimate bookingId={item.id} /></Suspense>;
    if (!reschedule) return null;
    return (
      <RescheduleBooking
        key={`${item.period.start.getTime()}:${item.period.end.getTime()}`}
        booking={item}
        bookings={data.bookings}
        timeOff={data.unavailable}
        today={data.today}
        canConfirm={item.status === 'accepted' && item.client_id === null && !data.chargedBookings.has(item.id)}
        onSaved={onRescheduled}
      />
    );
  };
};

const BookingsSection: React.FC<BookingsProps> = ({ data, onMove, onRescheduled }) => {
  const toolsOf = useBookingTools({ data, onRescheduled });
  const upcoming = data.bookings.filter(item => !ENDED.includes(item.status) && item.period.end.getTime() > data.now);
  const past = data.bookings.filter(item => !upcoming.includes(item)).reverse().slice(0, 20);
  return (
    <div className="space-y-4">
      <section aria-labelledby="agenda-proximos" className="space-y-3">
        <SectionTitle id="agenda-proximos">Próximos atendimentos</SectionTitle>
        {upcoming.length === 0 ? (
          <EmptyState>Nenhum atendimento marcado. Crie um abaixo ou responda aos pedidos em Pedidos.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {upcoming.map(item => (
              <BookingItem key={item.id} booking={item} receives={data.receives} reviewable={data.reviewable.has(item.id)} onMove={onMove}>
                {toolsOf(item)}
              </BookingItem>
            ))}
          </ul>
        )}
      </section>
      <PastBookings items={past} data={data} onMove={onMove} />
    </div>
  );
};

const PastBookings: React.FC<{ items: BookingView[] } & Omit<BookingsProps, 'onRescheduled'>> = ({ items, data, onMove }) =>
  items.length === 0 ? null : (
    <section aria-labelledby="agenda-anteriores" className="space-y-3">
      <SectionTitle id="agenda-anteriores">Anteriores</SectionTitle>
      <ul className="space-y-3">
        {items.map(item => (
          <BookingItem key={item.id} booking={item} receives={data.receives} reviewable={data.reviewable.has(item.id)} onMove={onMove} />
        ))}
      </ul>
    </section>
  );

const TeamShifts: React.FC<{ shifts: Data['shifts'] }> = ({ shifts }) => {
  if (shifts === null) {
    return (
      <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">
        Se você trabalha em uma equipe: não foi possível consultar seus plantões. <Link className={linkClass} to="/plantoes">Ver escala</Link>
      </p>
    );
  }
  if (shifts.length === 0) return null;
  return (
    <Card as="section">
      <SectionTitle id="agenda-plantoes">Plantões da equipe</SectionTitle>
      <ul className="divide-y divide-gray-100">
        {shifts.map(shift => <li key={shift.id} className="text-sm py-3">
          <strong>{formatPeriodBR(shift.period)}</strong>
          <p className="text-gray-700">{shift.team} · {shift.unit} · {shift.sector}</p>
          <p>{findOccupation(shift.occupation_slug)?.name ?? shift.occupation_slug}</p>
          <Link className={linkClass} to={shift.status === 'checked_in' ? '/plantoes?aba=ponto' : `/plantoes?dia=${todayInSaoPaulo(shift.period.start)}`}>
            {shift.status === 'checked_in' ? 'Ver ponto' : shift.status === 'assigned' ? 'Confirmar na escala' : 'Ver escala'}
          </Link>
        </li>)}
      </ul>
    </Card>
  );
};

// ---- Simple mode (plan QT-10, ui_journeys.trabalho) -------------------------------------

/** The next jobs, the hours in one line, and everything else of the old agenda under "Mais opções". */
const SimpleAgenda: React.FC<Omit<BookingsProps, 'onRescheduled'> & { providerId: string; loading: boolean; client: string; onChanged: () => void }> = ({
  data,
  onMove,
  providerId,
  loading,
  client,
  onChanged,
}) => {
  const { provider } = useProvider();
  const rides = useRideNetwork();
  const { notice, refused, move, say } = useJobMoves(onChanged);
  const toolsOf = useBookingTools({ data, onRescheduled: () => say('Atendimento reagendado.'), rides: rides.open });
  const next = data.bookings.filter(item => isOpen(item, data.now, data.today));
  const past = data.bookings.filter(item => !next.includes(item)).reverse().slice(0, 20);
  // The client canceled while the person was looking: the card is gone, and with it the reason
  const gone = past.find(item => item.id === refused);
  // Without hours and without a job, the hours are the one thing to do here. Decided once, when the screen opens:
  // after they are saved nothing moves under the finger
  const [hoursFirst] = useState(next.length === 0 && data.availability.length === 0);
  // Without an account the client has no way to pay: the only way out is above the list, unless someone waits for an answer
  const needsAccount = !data.receives && next.some(item => waitsForPayment(item));
  const waited = next.some(item => item.status === 'requested');
  const main = needsAccount && !waited ? undefined : mainJob(next, data.today);
  // "Marcar atendimento" of a client comes here with ?cliente=, and its form is a long way down: the screen opens on it
  const newBooking = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!client) return;
    newBooking.current?.focus({ preventScroll: true });
    newBooking.current?.scrollIntoView?.({ block: 'start' });
  }, [client]);

  const jobs = (
    <section key="jobs" aria-labelledby="agenda-proximos" className="space-y-3">
      <h2 id="agenda-proximos" className="text-lg font-bold text-gray-800">{simples.agenda.proximos}</h2>
      {needsAccount && <ReceivingNotice main={!waited} />}
      {next.length > 0 ? (
        <ul className="space-y-3">
          {next.map(item => (
            <li key={item.id}>
              <JobCard
                job={item}
                today={data.today}
                receives={data.receives}
                main={item.id === main}
                onMove={(to, reason) => move(item, to, reason)}
                tools={toolsOf(item)}
              />
            </li>
          ))}
        </ul>
      ) : provider.status === 'approved' && !hoursFirst ? (
        <SimpleEmpty title={simples.agenda.nenhum} text={simples.agenda.nenhumTexto} action={{ label: simples.agenda.verPedidos, to: '/pro/pedidos' }} />
      ) : (
        // No request arrives before the approval, and without hours those come first: a button here would lead in circles
        <p className="text-base text-gray-700">{simples.agenda.aparecem}</p>
      )}
    </section>
  );
  const hours = (
    <AvailabilityPresets key="hours" availability={data.availability} main={!needsAccount && !main} onChanged={onChanged}>
      <AvailabilitySection providerId={providerId} data={data} onChanged={onChanged} />
    </AvailabilityPresets>
  );
  return (
    <div className="mx-auto max-w-xl space-y-6">
      {notice && (
        <FocusedStatus key={notice.id}>
          {notice.text}
          {notice.charge && <Link to={`/pro/cobrancas?atendimento=${notice.charge}`} className={`${simpleSecondaryButton} mt-3`}>{simples.trabalho.cobrar}</Link>}
        </FocusedStatus>
      )}
      {gone && <FocusedStatus>{simples.trabalho.mudou(simples.trabalho.situacao[gone.status])}</FocusedStatus>}
      {hoursFirst ? [hours, jobs] : [jobs, hours]}
      {/* "Marcar atendimento" of a client's page comes here with ?cliente= */}
      <MoreOptions hint={simples.agenda.maisDica} open={client !== ''}>
        <div ref={newBooking} tabIndex={-1} className="scroll-mt-20 focus:outline-hidden">
          <NewBookingSection data={data} initialClient={client} loading={loading} onCreated={onChanged} />
        </div>
        <LaborLockNotice data={data} />
        <TimeOffSection providerId={providerId} data={data} onChanged={onChanged} />
        <PastBookings items={past} data={data} onMove={onMove} />
        <TeamShifts shifts={data.shifts} />
      </MoreOptions>
    </div>
  );
};

// ---- Page -----------------------------------------------------------------------------

const Agenda: React.FC = () => {
  const { provider } = useProvider();
  const [params] = useSearchParams();
  const data = useAsync(() => load(provider.id), provider.id);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rescheduled, setRescheduled] = useState(false);
  const { isNew } = useJourney('trabalho');
  // The payment arrives while the person looks at the agenda (plan QT-09). Without one to wait for, a slow reread is
  // enough: it keeps "Hoje" and "Amanhã" true on a phone that stays with the agenda open
  const paying = Boolean(data.data?.receives && data.data.bookings.some(item => waitsForPayment(item)));
  usePolling(data.reload, { enabled: isNew, intervalMs: paying ? 20_000 : 300_000, slowIntervalMs: paying ? 60_000 : 300_000 });

  if (data.loading && !data.data) return <PageStatus />;

  const move = async (id: string, to: BookingStatus, reason?: string) => {
    setError(null);
    setNotice(null);
    setRescheduled(false);
    try {
      const from = data.data?.bookings.find(item => item.id === id)?.status;
      setNotice(await transitionBooking(id, to, reason, from));
      data.reload();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="space-y-5">
      <ErrorAlert error={data.error} withAction={isNew} onRetry={data.reload} />
      <ErrorAlert error={error} />
      {notice && (
        <p role="status" className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-3">
          Atendimento cancelado. {notice}
        </p>
      )}
      {rescheduled && <p role="status" className="text-sm text-green-700">Atendimento reagendado.</p>}
      {data.data && (isNew ? (
        <SimpleAgenda
          data={data.data}
          providerId={provider.id}
          loading={data.loading}
          client={params.get('cliente') ?? ''}
          onMove={move}
          onChanged={data.reload}
        />
      ) : (
        <>
          <LaborLockNotice data={data.data} />
          <TeamShifts shifts={data.data.shifts} />
          <BookingsSection data={data.data} onMove={move} onRescheduled={() => { setRescheduled(true); data.reload(); }} />
          <NewBookingSection data={data.data} initialClient={params.get('cliente') ?? ''} loading={data.loading} onCreated={data.reload} />
          <AvailabilitySection providerId={provider.id} data={data.data} onChanged={data.reload} />
          <TimeOffSection providerId={provider.id} data={data.data} onChanged={data.reload} />
        </>
      ))}
    </div>
  );
};

const AgendaPage: React.FC = () => {
  const { isNew } = useJourney('trabalho');
  return (
    <ProPage title="Agenda">
      {/* The older sections and the shared alerts read at 16 px, with 48 px buttons */}
      <div className={isNew ? simpleScope : undefined}><Agenda /></div>
    </ProPage>
  );
};

export default AgendaPage;
