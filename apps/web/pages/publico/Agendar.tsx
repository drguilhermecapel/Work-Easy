import React, { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { toAppError } from '../../lib/errors';
import { formatCents } from '../../lib/money';
import { backendEnabled } from '../../lib/supabase';
import { lastBookableDayInSaoPaulo, todayInSaoPaulo } from '../../lib/timezone';
import type { Period } from '../../lib/tstzrange';
import { useAsync } from '../../lib/useAsync';
import { clearDraft, readDraft, useDraft } from '../../lib/useDraft';
import { useGoOn, useWhenHere } from '../../lib/whenHere';
import { INSTANT_LEAD_MS, NOTES_MAX, bookDirect, getProviderPage, type ProviderPage } from '../../services/discovery';
import { listNeighborhoods } from '../../services/neighborhoods';
import DistrictField from '../../components/address/DistrictField';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import TermsGate from '../../components/TermsGate';
import SlotPicker from '../../components/cliente/SlotPicker';
import { formatDuration, formatLongDay, formatPriceRange, formatTime } from '../../components/cliente/format';
import LargeChoice from '../../components/ui/LargeChoice';
import StepFlow, { type FlowStep } from '../../components/ui/StepFlow';
import { cardClassRoomy, simpleButton, simpleInput, simpleLabel, simpleSecondaryButton } from '../../components/ui/classes';
import { useLateNotice } from '../../components/ui/useLateNotice';
import { simpleScope } from '../../components/ui/simpleScope';
import { falha } from '../../copy/comum/falha';
import { agendar as t } from '../../copy/cliente/agendar';
import { naHora } from '../../copy/cliente/naHora';

/** When a service has no duration, slots are looked up for one hour. */
const DEFAULT_DURATION = 60;

interface Draft {
  serviceId: string;
  /** The chosen hour, as ISO instants. */
  start: string;
  end: string;
  /** Neighborhood: who books at once has to say it; for the others it helps the professional to answer. */
  where: string;
  notes: string;
}
const EMPTY: Draft = { serviceId: '', start: '', end: '', where: '', notes: '' };

/**
 * One question per screen (DD237): which service, when, and one screen to confirm. The answers wait for 24 hours, so
 * whoever signs in on the way comes back to the last screen.
 */
const BookingFlow: React.FC<{ page: ProviderPage; onStale: () => void }> = ({ page, onStale }) => {
  const { provider, services } = page;
  const auth = useAuth();
  const navigate = useNavigate();
  const draftKey = `agendar:${provider.slug}`;
  const [draft, setDraft, forget] = useDraft<Draft>(draftKey, EMPTY);
  /** An hour kept from another visit may be over. One picked now is in the server's list, whatever the phone's clock says. */
  const [after, setAfter] = useState(() => Date.now());
  const [error, setError] = useState<unknown>(null);
  const sending = useRef(false);
  const whenHere = useWhenHere();
  const late = useLateNotice();
  const { goOn, goOnSent, going, sent, setSent } = useGoOn();
  const update = (changes: Partial<Draft>) => setDraft({ ...draft, ...changes });

  const service = services.length === 1 ? services[0] : services.find(item => item.id === draft.serviceId);
  /** Confirmed at once, for the closed price shown (plan SC-11). */
  const instant = service?.instant_booking === true;
  const chosen: Period | null = draft.start ? { start: new Date(draft.start), end: new Date(draft.end) } : null;
  const slot = chosen && chosen.start.getTime() > after ? chosen : null;
  const places = useAsync(listNeighborhoods, 'lugares');
  const where = places.data?.find(item => item.id === draft.where)?.id;
  /** While the list has not come, the one chosen before goes as it was: the server checks it. */
  const told = where ?? (places.data ? undefined : draft.where || undefined);
  /** Written and not chosen: without a word, the booking would go without it. */
  const [typed, setTyped] = useState('');
  const halfWritten = !instant && !where && !places.error && typed.trim() !== '';
  const signedIn = auth.isAuthenticated ? auth.authUser : null;
  const toOthers = `/pedido?servico=${encodeURIComponent(service?.occupation_slug ?? services[0].occupation_slug)}`;

  const submit = async (): Promise<boolean> => {
    // It was sent already, or the sign-in is coming
    if (going()) return false;
    if (!signedIn) {
      goOn(`/entrar?next=${encodeURIComponent(`/agendar/${encodeURIComponent(provider.slug)}`)}`);
      return false;
    }
    if (sending.current || !service || !slot) return false;
    sending.current = true;
    setError(null);
    try {
      const id = await bookDirect({
        clientId: signedIn.id,
        providerId: provider.id,
        serviceId: service.id,
        period: slot,
        notes: draft.notes,
        neighborhoodId: told,
        ...(instant ? { instantPriceCents: service.price_min_cents } : {}),
      });
      // Who left and came back before this answer sees it as not sent. Another service begun meanwhile is left alone
      const kept = readDraft<Draft>(draftKey)?.serviceId === draft.serviceId;
      if (kept) {
        forget();
        clearDraft(`${draftKey}:passo`);
      }
      const path = `/atendimentos/${id}`;
      setSent(path);
      // It takes the place of the confirmation. Who went to another screen meanwhile finds it in "Meus serviços"
      whenHere(() => goOnSent(path), kept ? { path: `/agendar/${encodeURIComponent(provider.slug)}` } : {});
      return true;
    } catch (err) {
      setError(err);
      late.failed(falha.oQue.horario, err);
      // Someone was faster: back to the hours, read again
      if (toAppError(err).code === 'slot_unavailable') update({ start: '', end: '' });
      else if (toAppError(err).code === 'price_changed') onStale();
      return false;
    } finally {
      sending.current = false;
    }
  };

  const serviceStep: FlowStep = {
    id: 'servico',
    title: t.servico,
    canContinue: !!service,
    ownActions: true,
    content: ({ next }) => (
      <ul className="space-y-3">
        {services.map(item => (
          <li key={item.id}>
            <LargeChoice
              icon={<CalendarPlus size={24} />}
              label={item.title}
              description={t.opcao(
                formatPriceRange(item.price_min_cents, item.price_max_cents, item.unit),
                item.duration_minutes ? formatDuration(item.duration_minutes) : null,
              )}
              onClick={() => {
                // Another service may take another time
                update({ serviceId: item.id, ...(item.id === draft.serviceId ? {} : { start: '', end: '' }) });
                next();
              }}
            />
          </li>
        ))}
      </ul>
    ),
  };

  const whenStep: FlowStep = {
    id: 'quando',
    title: t.quando,
    canContinue: !!slot,
    ownActions: true,
    content: ({ next }) => (
      <div className="space-y-4">
        <ErrorAlert error={error} />
        {service && (
          <SlotPicker
            providerId={provider.id}
            fromDay={todayInSaoPaulo()}
            minutes={service.duration_minutes ?? DEFAULT_DURATION}
            leadMs={instant ? INSTANT_LEAD_MS : 0}
            onPick={period => {
              setError(null);
              setAfter(0);
              update({ start: period.start.toISOString(), end: period.end.toISOString() });
              next();
            }}
            agenda={{
              full: t.lotado,
              others: <Link to={toOthers} className={`${simpleSecondaryButton} no-underline`}>{t.outros}</Link>,
              lastDay: lastBookableDayInSaoPaulo(),
            }}
          />
        )}
      </div>
    ),
  };

  const confirmStep: FlowStep = {
    id: 'confirmar',
    title: instant ? naHora.confirmar : t.confira,
    canContinue: !!service && !!slot && (!instant || !!where) && !halfWritten && !auth.loading,
    missing: halfWritten ? t.bairroPelaMetade : instant && !where ? t.faltaBairro : undefined,
    content: service && slot && (
      <div className="space-y-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-xl bg-gray-50 p-4">
          <dt className="text-gray-600">{t.resumo.servico}</dt>
          <dd className="font-medium text-gray-800 break-words">{service.title}</dd>
          <dt className="text-gray-600">{t.resumo.quando}</dt>
          <dd className="font-medium text-gray-800">{naHora.quando(formatLongDay(slot.start), formatTime(slot.start), formatTime(slot.end))}</dd>
          <dt className="text-gray-600">{t.resumo.preco}</dt>
          <dd className="font-medium text-gray-800">
            {instant ? formatCents(service.price_min_cents) : t.precoInicial(formatPriceRange(service.price_min_cents, null, service.unit))}
          </dd>
        </dl>
        <p>{instant ? naHora.depois : `${t.aceite(provider.display_name)} ${t.precoAjuda}`}</p>
        {(instant || !places.error) && (
          <>
            <DistrictField
              id="agendar-lugar"
              label={instant ? naHora.pagina.bairro : t.bairro}
              districts={places.data}
              failed={!!places.error}
              optional={!instant}
              onText={setTyped}
              value={where ?? ''}
              onChange={id => update({ where: id })}
            />
            <ErrorAlert error={places.error} withAction onRetry={places.reload} />
          </>
        )}
        <div>
          <label htmlFor="agendar-recado" className={simpleLabel}>{t.recado}</label>
          <textarea
            id="agendar-recado"
            rows={3}
            maxLength={NOTES_MAX}
            className={simpleInput}
            value={draft.notes}
            onChange={event => update({ notes: event.target.value })}
          />
        </div>
        {!signedIn && !auth.loading && <p>{t.entrarAviso}</p>}
        <ErrorAlert error={error} />
      </div>
    ),
  };

  if (sent) return <PageStatus text={t.enviado} />;
  const flow = (
    <StepFlow
      steps={services.length > 1 ? [serviceStep, whenStep, confirmStep] : [whenStep, confirmStep]}
      onFinish={submit}
      finishLabel={instant ? (signedIn ? naHora.agendar : naHora.entrarAgendar) : signedIn ? t.pedir : t.entrarPedir}
      draftKey={draftKey}
      onExit={() => navigate(`/p/${encodeURIComponent(provider.slug)}`)}
    />
  );
  return signedIn ? <TermsGate userId={signedIn.id}>{flow}</TermsGate> : flow;
};

const Agendar: React.FC = () => {
  const { slug = '' } = useParams();
  const auth = useAuth();
  const page = useAsync(() => (backendEnabled ? getProviderPage(slug) : Promise.resolve(null)), `${backendEnabled}:${slug}`);

  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title={t.demoTitulo}>
        <p>{t.demoTexto}</p>
      </BackendNotice>
    );
  }
  // Wait for the session too: otherwise a signed-in user would first see "Entrar e pedir"
  if (auth.loading || (page.loading && !page.data && !page.error)) return <PageStatus />;
  const shell = `${simpleScope} mx-auto max-w-xl space-y-5 px-4 py-6 text-base text-gray-700`;
  if (page.error && !page.data) {
    return (
      <div className={shell}>
        <ErrorAlert error={page.error} withAction onRetry={page.reload} />
      </div>
    );
  }
  if (!page.data) {
    return (
      <BackendNotice title={t.naoEncontrado}>
        <p>{t.naoEncontradoAjuda}</p>
      </BackendNotice>
    );
  }
  const { provider, services, availability, occupations } = page.data;
  return (
    <div className={shell}>
      <h1 className="text-base font-semibold text-primary break-words">{t.titulo(provider.display_name)}</h1>
      {services.length === 0 || availability.length === 0 ? (
        <div className={`${cardClassRoomy} space-y-4`}>
          <p className="text-lg font-bold text-gray-800">{t.semAgenda}</p>
          <p>{t.semAgendaAjuda}</p>
          <Link to={occupations[0] ? `/pedido?servico=${encodeURIComponent(occupations[0].slug)}` : '/pedido'} className={`${simpleButton} no-underline`}>
            {t.pedirServico}
          </Link>
        </div>
      ) : (
        <BookingFlow page={page.data} onStale={page.reload} />
      )}
    </div>
  );
};

export default Agendar;
