import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import TermsGate from '../../components/TermsGate';
import DistrictField from '../../components/address/DistrictField';
import CityInterest from '../../components/cliente/CityInterest';
import { InstantList, InstantSummary } from '../../components/cliente/InstantOptions';
import PilotWaitlist from '../../components/cliente/PilotWaitlist';
import RequestSummary from '../../components/cliente/RequestSummary';
import ServiceQuestion from '../../components/cliente/ServiceQuestion';
import WhenQuestion from '../../components/cliente/WhenQuestion';
import Button from '../../components/ui/Button';
import StepFlow, { type FlowState, type FlowStep } from '../../components/ui/StepFlow';
import { simpleInput, simpleLabel } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';
import { loadPublicSettings } from '../../config/features';
import { openServices } from '../../config/launchCell';
import { useAuth } from '../../contexts/AuthContext';
import { chamarAgora } from '../../copy/cliente/chamarAgora';
import { naHora } from '../../copy/cliente/naHora';
import { pedido as t } from '../../copy/cliente/pedido';
import { bairro } from '../../copy/comum/bairro';
import { districtLabel, searchDistricts } from '../../lib/districtSearch';
import { AppError, toAppError } from '../../lib/errors';
import { trackStep, type JourneyStep, type StepPhase } from '../../lib/journey';
import { clearPendingRequestId, clearRequestDraft, pendingRequestId } from '../../lib/requestDraft';
import { clearDraft, readDraft, useDraft } from '../../lib/useDraft';
import { useAsync } from '../../lib/useAsync';
import { useGoOn, useWhenHere } from '../../lib/whenHere';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { fetchMissingRequiredConsents, updateProfile } from '../../services/account';
import { callNow, callNowRange } from '../../services/callNow';
import { bookDirect, instantOptions, searchProviders, type InstantOption } from '../../services/discovery';
import { listNeighborhoods } from '../../services/neighborhoods';
import { createRequest } from '../../services/requests';
import {
  EMPTY_GUIDED,
  addDays,
  allAnswered,
  buildDescription,
  namedService,
  openedBy,
  toldText,
  wantedDay,
  whenReady,
  whenText,
  whenToKeep,
  type GuidedDraft,
} from './pedidoGuiadoModel';
import { useServiceSearch } from './useServiceSearch';

// The request in 3 decisions of plan SC-05 (ui_journeys.cliente): what, where, when, then one screen to confirm.
// The answers and the screen the person is on are kept for 24 hours (lib/useDraft.ts), so signing in on the way
// comes back to the confirmation. Sending is idempotent: the same request id is reused on a retry.

const DRAFT_KEY = 'pedido-guiado';
const LAST_KEY = 'pedido-ultimo-bairro';
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
/** Looking for people to book at once never holds the request for longer than this. */
const INSTANT_WAIT_MS = 4000;

/** The options for the day asked ("as soon as possible" also looks at tomorrow); none on a failure or a long wait. */
const findInstant = async (occupation: string, neighborhoodId: string, day: string, period: string, alsoNextDay: boolean): Promise<InstantOption[]> => {
  const look = async () => {
    const found = await instantOptions({ occupation, neighborhoodId, day, period });
    return found.length > 0 || !alsoNextDay ? found : instantOptions({ occupation, neighborhoodId, day: addDays(day, 1), period });
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<InstantOption[]>(resolve => {
    timer = setTimeout(() => resolve([]), INSTANT_WAIT_MS);
  });
  try {
    return await Promise.race([look(), late]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};

/** What the history entry says besides the question (StepFlow). */
interface Entry extends FlowState {
  /** Another screen (the Home, a search) sends what the person typed there, never in the address. */
  frase?: string;
  /** A link named the service, so this visit has one question less. */
  comServico?: boolean;
  /** Back from the sign-in (EntrarSimples): true for who has just signed in, false for who already had. */
  entrou?: boolean;
}

interface LastDistrict {
  id: string;
  known?: string;
}

/** Whether a screen of this site comes before this one (the count is of the router). */
const cameFromHere = () => ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;

const PedidoGuiado: React.FC<{ servico: string | null }> = ({ servico }) => {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const entry = (location.state ?? {}) as Entry;
  const today = todayInSaoPaulo();

  const [stored, setDraft, forget] = useDraft<GuidedDraft>(DRAFT_KEY, EMPTY_GUIDED);
  /** What is typed in "Onde?" and is not an answer yet. */
  const [districtText, setDistrictText, forgetDistrictText] = useDraft<string>(`${DRAFT_KEY}:onde`, '');
  /** The answers when the person tapped "Mudar". */
  const [before, setBefore] = useState<GuidedDraft | null>(null);
  // The version before this one kept only the id
  const [last, setLast] = useDraft<LastDistrict | string>(LAST_KEY, '', YEAR_MS);
  const lastDistrict: LastDistrict = typeof last === 'string' ? { id: last } : last;

  const link = findOccupation(servico)?.slug;
  const phrase = typeof entry.frase === 'string' && entry.frase.trim() ? entry.frase.trim() : undefined;
  const brings = link !== undefined || phrase !== undefined;
  // After sending, the phone's Back passes by the sign-in (which sends whoever is in here again) and by the questions
  // of a request that is gone: on to the screen before them
  const passing = entry.entrou === false || (!brings && entry.passo !== undefined && entry.passo !== 'oque');
  const gone = passing && !stored.occupationSlug && !stored.phrase && !stored.neighborhood;
  const arriving = brings && !gone;
  const opened = useMemo(() => (arriving ? openedBy(stored, link, phrase) : stored), [arriving, stored, link, phrase]);
  // "Mudar" and then "Voltar" without a new answer: the one from before stands
  const draft = before && entry.passo === 'confirmar' && !allAnswered(opened, today) ? before : opened;
  const update = (changes: Partial<GuidedDraft>) => setDraft({ ...draft, ...changes });
  const occupation = findOccupation(draft.occupationSlug);
  // The link answered the first question; "Mudar" on the last screen still opens it
  const short = (link !== undefined || entry.comServico) && !!occupation && entry.passo !== 'oque';

  // Read once: from here on these are the person's own answers
  if (draft !== stored) {
    setDraft(draft);
    setDistrictText('');
    setBefore(null);
  } else if (before && before !== draft && entry.passo === 'confirmar') {
    // Back on the last screen with a new answer: there is nothing left to give back
    setBefore(null);
  }
  // ... so the address lets go of the service, or it would undo "Mudar" and the way back from the sign-in. StepFlow
  // holds "confirmar" back at the first question without an answer
  const readLink = useEffectEvent(() => {
    const search = new URLSearchParams(location.search);
    search.delete('servico');
    navigate(
      { pathname: location.pathname, search: search.toString() },
      { replace: true, state: { ...entry, frase: undefined, passo: 'confirmar', comServico: link !== undefined } satisfies Entry },
    );
  });
  useEffect(() => {
    if (arriving) readLink();
  }, [arriving]);

  const leave = () => (cameFromHere() && !entry.entrou ? navigate(-1) : navigate('/'));
  // In its place: this entry would send on again whoever goes back to it, and never let them out of the site
  const goPast = useEffectEvent(() => (cameFromHere() && !entry.entrou ? navigate(-1) : navigate('/', { replace: true })));
  useEffect(() => {
    if (gone) goPast();
  }, [gone, location.key]);

  const [error, setError] = useState<unknown>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // The button is always in reach at the bottom, and the refusal may be out of sight
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'center' });
  }, [error]);
  /** Who tries to send without having accepted the current terms is asked for them there, in the place of the questions. */
  const [terms, setTerms] = useState({ askedAt: '', accepted: false });
  const nameRef = useRef<HTMLHeadingElement>(null);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const sending = useRef(false);
  const whenHere = useWhenHere();
  const { goOn, goOnSent, going, sent, setSent } = useGoOn();

  // The first field shows the phrase, or the service that a link named
  const query = draft.phrase || (occupation?.name ?? '');
  const search = useServiceSearch(query, draft.phrase !== '' && !occupation);

  const remote = useAsync(listNeighborhoods, 'pedido-guiado-bairros');
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const listed = remote.data?.find(item => item.id === draft.neighborhood);
  // The answer in the draft holds while the list loads, and when it fails
  const districtName = listed?.name ?? (remote.data || !draft.neighborhood ? undefined : draft.neighborhoodName);
  const district = districtName ? { id: draft.neighborhood, name: districtName, label: districtLabel(districtName, draft.known) } : null;
  const pilot = settings.data?.pilotNeighborhoods ?? [];
  // A list of the owner that names no district (a typo) must not close the whole city
  const served = remote.data?.filter(item => pilot.includes(item.slug)) ?? [];
  const isOutside = (id: string) => served.length > 0 && !served.some(item => item.id === id);
  const outside = !!listed && isOutside(listed.id);
  // With the launch cell on, a service it has not opened takes only the waiting list, in any district
  const open = served.length > 0 ? openServices(pilot, settings.data?.featuredOccupations ?? []) : null;
  const soon = !!occupation && open !== null && !open.includes(occupation.slug);
  const waits = outside || (soon && !!district);
  /** "Qual é a sua cidade?" is open: "Continuar" would look like the button of that question. */
  const [cityOpen, setCityOpen] = useState(false);

  const signedIn = auth.isAuthenticated && !!auth.authUser;
  const askName = signedIn && !auth.loading && !auth.profile?.full_name;
  const place = occupation && district ? `${occupation.slug}:${district.id}` : null;

  // Said before the sign-in: nobody attends this service there yet. A search that fails says nothing
  const nobody = useAsync(
    () =>
      occupation && district
        ? searchProviders({ occupation: occupation.slug, neighborhoodId: district.id, limit: 1 }).then(found => found.length === 0, () => false)
        : Promise.resolve(false),
    `alguem:${place ?? ''}`,
  );

  // Plan SC-12: the price range of who can be called now. "Agora" is offered only when there is someone.
  const callKey = settings.data?.callNowEnabled ? place : null;
  const callable = useAsync(
    () => (callKey && occupation && district ? callNowRange(occupation.slug, district.id).catch(() => null) : Promise.resolve(null)),
    `chamar-agora:${callKey ?? ''}`,
  );
  const now = draft.when === 'now';
  const urgent = now || draft.when === 'asap';
  const range = callable.data ?? null;
  // Who can be called now is somebody, whatever the search answered
  const alone = nobody.data === true && !range;

  // Plan SC-11: who can be booked at once for these answers. Without anyone, the request goes on as always.
  const asked = wantedDay(draft, today);
  const instantKey =
    settings.data?.instantBookingEnabled && !now && occupation && district && asked ? [occupation.slug, district.id, asked, draft.when, draft.period].join(':') : null;
  const instant = useAsync(
    () =>
      instantKey && occupation && district && asked
        ? findInstant(occupation.slug, district.id, asked, draft.when === 'asap' ? 'qualquer' : draft.period, draft.when === 'asap')
        : Promise.resolve([] as InstantOption[]),
    `na-hora:${instantKey ?? ''}`,
  );
  const offered = instantKey !== null && draft.proposalsFor !== instantKey && (!instant.data || instant.data.length > 0);
  const picked = offered && draft.instant?.key === instantKey ? draft.instant : null;
  const pickedOption = instant.data?.find(option => option.service_id === picked?.serviceId);
  const pickedSlot = pickedOption?.slots.find(slot => slot.start.toISOString() === picked?.start);
  const [booking, setBooking] = useState(false);

  /** What both ways of finishing share: signed in, online, one at a time, the terms accepted, the name saved. */
  const submit = async (run: (clientId: string) => Promise<string>, onError?: (error: AppError) => void): Promise<boolean> => {
    // It was sent already, or the sign-in is coming
    if (going()) return false;
    if (!signedIn) {
      // The draft keeps the answers: coming back from /entrar opens this screen, with as many steps as it had
      goOn(`/entrar?next=${encodeURIComponent(short ? `/pedido?servico=${draft.occupationSlug}` : '/pedido')}`);
      return false;
    }
    if (sending.current || !auth.authUser || !district) return false;
    if (navigator.onLine === false) {
      setError(new AppError('offline'));
      return false;
    }
    const clientId = auth.authUser.id;
    sending.current = true;
    setError(null);
    try {
      // Only now: the questions are never taken away from who is answering them
      if ((await fetchMissingRequiredConsents(clientId)).length > 0) {
        setTerms({ askedAt: location.key, accepted: false });
        nameRef.current?.focus();
        return false;
      }
      if (askName && draft.name.trim()) {
        await updateProfile(clientId, { full_name: draft.name.trim() });
        auth.refreshProfile?.();
      }
      const path = await run(clientId);
      setSent(path);
      setLast({ id: district.id, known: draft.known });
      // Who left and came back before this answer sees it as not sent. Another service begun meanwhile is left alone
      const kept = readDraft<GuidedDraft>(DRAFT_KEY)?.occupationSlug === draft.occupationSlug;
      if (kept) {
        forget();
        forgetDistrictText();
        clearDraft(`${DRAFT_KEY}:passo`);
      }
      clearRequestDraft();
      // It takes the place of the confirmation, which has nothing left to confirm. Who went to another screen
      // meanwhile finds it in "Meus serviços"
      whenHere(() => goOnSent(path), kept ? { path: '/pedido' } : {});
      return true;
    } catch (err) {
      setError(err);
      onError?.(toAppError(err));
      return false;
    } finally {
      sending.current = false;
    }
  };

  const book = async () => {
    if (!pickedOption || !pickedSlot || !occupation || !district) return;
    setBooking(true);
    await submit(
      async clientId => {
        const id = await bookDirect({
          clientId,
          providerId: pickedOption.provider_id,
          serviceId: pickedOption.service_id,
          period: pickedSlot,
          instantPriceCents: pickedOption.price_cents,
          neighborhoodId: district.id,
          notes: buildDescription(draft, occupation.name, district.label),
        });
        trackStep('pedido', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
        return `/atendimentos/${id}`;
      },
      ({ code }) => {
        // Without an answer it may be booked already, and the same tap again finds that out (book_instant)
        if (code === 'network' || code === 'offline' || code === 'timeout') return;
        // The hour may be gone or the price may have changed: back to the list, read again
        update({ instant: null });
        instant.reload();
      },
    );
    setBooking(false);
  };

  const send = () => {
    const description = occupation && district ? buildDescription(draft, occupation.name, district.label) : '';
    const answers = [occupation?.slug, district?.id, description, asked, draft.when, draft.period];
    const account = auth.authUser?.id;
    const key = JSON.stringify([account, answers]);
    // Read at the tap: while this one waits, the answer to the same request, sent before leaving this screen, forgets it
    if (account && attempt.current?.key !== key) attempt.current = { key, id: pendingRequestId(account, answers) };
    const requestId = attempt.current?.id;
    return submit(async clientId => {
      if (!occupation || !district || !asked) throw new AppError('invalid_input');
      const request = await createRequest({
        clientId,
        requestId,
        occupationSlug: occupation.slug,
        neighborhoodId: district.id,
        description,
        preferredDates: whenToKeep(draft, today),
        urgent,
        wantedDay: asked,
        wantedPeriod: urgent ? null : draft.period,
      });
      // The request exists already: when the call does not go out, its screen says so and it waits for proposals
      const told = now && range ? await callNow(request.id, range.price_max_cents).catch(() => 0) : 1;
      clearPendingRequestId(clientId, requestId);
      attempt.current = null;
      return `/pedidos/${request.id}${told > 0 ? '' : '?chamada=nao'}`;
    });
  };

  const whatStep: FlowStep = {
    id: 'oque',
    title: t.oQue,
    canContinue: !!occupation,
    missing: search.matches.length > 0 ? t.falta.tocarServico : !search.typed ? t.falta.escreverServico : search.failed ? t.falta.semBusca : t.falta.outrasPalavras,
    content: ({ next, missingId }) => (
      <ServiceQuestion
        query={query}
        named={!draft.phrase}
        chosen={occupation}
        search={search}
        accountId={auth.authUser?.id}
        missingId={missingId}
        onType={text => update({ phrase: text, occupationSlug: namedService(text)?.slug ?? '', question: undefined })}
        onPick={(slug, question) => {
          update({ occupationSlug: slug, question });
          next();
        }}
      />
    ),
  };

  const missingPlace = () => {
    if (!remote.data) return remote.error ? t.falta.semBairros : t.falta.esperarBairros;
    if (districtText.trim() === '') return t.falta.escreverBairro;
    return searchDistricts(districtText, remote.data).length > 0 ? t.falta.tocarBairro : t.falta.listaDeBairros;
  };

  const whereStep: FlowStep = {
    id: 'onde',
    title: t.onde,
    canContinue: !!district && !waits,
    // Kept by its id only, in a draft of the version before this one: the name comes with the list
    answered: !!draft.neighborhood && !remote.data,
    ownActions: waits || cityOpen,
    missing: missingPlace(),
    content: ({ next, missingId }) => (
      <div className="space-y-4">
        {soon && !district && (
          <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5 text-base text-gray-800">
            <p className="font-semibold">{t.emBreve(occupation.name)}</p>
            <p>{t.emBreveBairro}</p>
          </div>
        )}
        <DistrictField
          id="pedido-onde"
          label={t.onde}
          hideLabel
          districts={remote.data}
          failed={!!remote.error}
          value={draft.neighborhood}
          chosenName={draft.neighborhoodName}
          known={draft.known}
          last={lastDistrict.id}
          lastKnown={lastDistrict.known}
          messageId={remote.error ? undefined : missingId}
          initialText={districtText}
          onText={setDistrictText}
          onChange={(id, known) => update({ neighborhood: id, neighborhoodName: remote.data?.find(item => item.id === id)?.name, known })}
          onPick={id => {
            if (!soon && !isOutside(id)) next();
          }}
        />
        {!!remote.error && (
          <div aria-describedby={missingId}>
            <ErrorAlert error={remote.error} withAction onRetry={remote.reload} />
          </div>
        )}
        {waits && district && (
          <PilotWaitlist
            key={`${occupation?.slug}:${district.id}`}
            district={{ value: district.id, name: district.label }}
            occupationSlug={occupation?.slug ?? null}
            soonService={soon ? occupation.name : undefined}
            userId={auth.authUser?.id ?? null}
          />
        )}
        <CityInterest onOpen={setCityOpen} />
      </div>
    ),
  };

  const whenStep: FlowStep = {
    id: 'quando',
    title: t.quando,
    canContinue: whenReady(draft, today),
    missing: draft.when === 'day' ? t.falta.calendario : t.falta.tocarDia,
    content: ({ next, missingId }) => <WhenQuestion answer={draft} today={today} callable={!!range} missingId={missingId} onAnswer={update} onDone={next} />,
  };

  const nameField = askName && (
    <div>
      <label htmlFor="pedido-nome" className={simpleLabel}>
        {t.nome}
      </label>
      <input id="pedido-nome" className={simpleInput} autoComplete="name" value={draft.name} onChange={e => update({ name: e.target.value })} />
    </div>
  );
  const problem = (
    <div ref={errorRef}>
      <ErrorAlert error={error} />
    </div>
  );

  const instantStep: FlowStep = {
    id: 'confirmar',
    title: pickedOption && pickedSlot ? naHora.confirmar : naHora.titulo,
    ownActions: true,
    content:
      pickedOption && pickedSlot ? (
        <div className="space-y-4">
          <InstantSummary option={pickedOption} slot={pickedSlot} />
          {nameField}
          {!signedIn && !auth.loading && <p className="text-base text-gray-700">{t.entrarAviso}</p>}
          {problem}
          <Button variant="simple" disabled={booking || auth.loading} onClick={() => void book()}>
            {booking ? naHora.agendando : signedIn ? naHora.agendar : naHora.entrarAgendar}
          </Button>
          <Button variant="simpleSecondary" disabled={booking} onClick={() => update({ instant: null })}>
            {naHora.outro}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {problem}
          <InstantList
            options={instant.data}
            onPick={(option, slot) => {
              setError(null);
              update({ instant: { key: instantKey ?? '', serviceId: option.service_id, start: slot.start.toISOString() } });
            }}
            onProposals={() => {
              setError(null);
              update({ proposalsFor: instantKey ?? undefined });
            }}
          />
        </div>
      ),
  };

  const told = toldText(draft, occupation?.name ?? '');
  const brought = toldText({ phrase: draft.phrase }, occupation?.name ?? '') !== '';
  const confirmStep: FlowStep = offered ? instantStep : {
    id: 'confirmar',
    title: now && range ? chamarAgora.confirmar : t.confirmar,
    canContinue: !!occupation && !!district && whenReady(draft, today) && !auth.loading && !(now && callable.loading),
    missing: district ? undefined : remote.loading ? t.falta.esperarBairros : t.resumo.bairro.falta,
    // Close together: on a small phone the line that says nobody attends there still fits above the button
    content: ({ goTo, missingId }) => (
      <div className="space-y-3">
        {signedIn && (entry.entrou || terms.accepted) && (
          <p role="status" className="text-base font-semibold text-green-800">
            {terms.accepted ? t.aceitou : t.voltou}
          </p>
        )}
        <RequestSummary
          service={occupation?.name ?? ''}
          place={district?.label ?? (draft.neighborhood && remote.loading ? bairro.carregando : '')}
          when={whenText(draft, today)}
          missingId={missingId}
          onChange={question => {
            setError(null);
            setBefore(draft);
            setDistrictText('');
            goTo(question);
          }}
        />
        {alone && district && (
          <div role="status" className="space-y-1 rounded-xl border border-amber-100 bg-amber-50 p-3 text-base text-gray-800">
            <p className="font-semibold">{t.ninguem(draft.known ?? district.name)}</p>
            <p>{t.ninguemAjuda}</p>
          </div>
        )}
        {now && !callable.loading && !alone && (
          <div className="space-y-1 text-base text-gray-800">
            {range && <p className="text-lg font-bold">{chamarAgora.faixa(formatCents(range.price_min_cents), formatCents(range.price_max_cents))}</p>}
            <p>{range ? chamarAgora.comoFunciona : chamarAgora.semNinguem}</p>
          </div>
        )}
        <div>
          <label htmlFor="pedido-mais" className={simpleLabel}>
            {draft.question ? t.perguntaOpcional(draft.question) : brought ? t.contou : t.mais}
          </label>
          <textarea
            id="pedido-mais"
            className={`${simpleInput} min-h-24`}
            maxLength={1500}
            aria-describedby="pedido-mais-ajuda"
            value={told}
            onChange={e => update({ told: { of: draft.phrase, text: e.target.value } })}
          />
          <p id="pedido-mais-ajuda" className="mt-1 text-base text-gray-600">
            {t.maisAjuda}
          </p>
        </div>
        {nameField}
        {auth.loading && (
          <p role="status" className="text-base text-gray-600">
            {t.carregandoConta}
          </p>
        )}
        <p className="text-base text-gray-700">{signedIn ? t.privacidade : t.entrarAviso}</p>
        {problem}
      </div>
    ),
  };

  const onStep = useCallback(
    (id: string, phase: StepPhase) => trackStep('pedido', id as JourneyStep<'pedido'>, phase, { hasAccount: signedIn, uiVersion: 'nova' }),
    [signedIn],
  );
  const steps = short ? [whereStep, whenStep, confirmStep] : [whatStep, whereStep, whenStep, confirmStep];
  const flow = (
    <StepFlow
      steps={steps}
      onFinish={send}
      finishLabel={now && range ? (signedIn ? chamarAgora.chamar : chamarAgora.entrarChamar) : signedIn ? t.enviar : t.entrarEnviar}
      draftKey={DRAFT_KEY}
      track={{ journey: 'pedido', hasAccount: signedIn, onStep }}
      onExit={leave}
    />
  );

  if (gone) return null;
  if (sent) return <PageStatus text={t.enviado} />;
  return (
    <div className={`${simpleScope} mx-auto max-w-xl space-y-2 px-4 py-4`}>
      <h1 ref={nameRef} tabIndex={-1} className="text-base font-semibold text-primary focus:outline-hidden">
        {occupation?.name ?? t.titulo}
      </h1>
      {terms.askedAt === location.key && auth.authUser ? (
        <TermsGate
          userId={auth.authUser.id}
          onAccepted={() => {
            setTerms({ askedAt: '', accepted: true });
            nameRef.current?.focus();
          }}
        >
          {flow}
        </TermsGate>
      ) : (
        flow
      )}
    </div>
  );
};

export default PedidoGuiado;
