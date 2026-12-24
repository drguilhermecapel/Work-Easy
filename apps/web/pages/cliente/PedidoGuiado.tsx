import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { searchCatalog } from '../../catalog/search';
import { SearchExits, useLexicalEngine } from '../../catalog/useLexicalEngine';
import ErrorAlert from '../../components/ErrorAlert';
import TermsGate from '../../components/TermsGate';
import CityInterest from '../../components/cliente/CityInterest';
import { InstantList, InstantSummary } from '../../components/cliente/InstantOptions';
import PilotWaitlist from '../../components/cliente/PilotWaitlist';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import StepFlow, { type FlowStep } from '../../components/ui/StepFlow';
import { simpleInput } from '../../components/ui/classes';
import { features, loadPublicSettings } from '../../config/features';
import { useAuth } from '../../contexts/AuthContext';
import { chamarAgora } from '../../copy/cliente/chamarAgora';
import { naHora } from '../../copy/cliente/naHora';
import { pedido as t } from '../../copy/cliente/pedido';
import { foldText } from '../../catalog/lexicalSearch';
import { AppError } from '../../lib/errors';
import { trackStep, type JourneyStep, type StepPhase } from '../../lib/journey';
import { clearPendingRequestId, clearRequestDraft, pendingRequestId, readRequestDraft } from '../../lib/requestDraft';
import { clearDraft, useDraft } from '../../lib/useDraft';
import { useAsync } from '../../lib/useAsync';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { updateProfile } from '../../services/account';
import { callNow, callNowRange } from '../../services/callNow';
import { bookDirect, instantOptions, type InstantOption } from '../../services/discovery';
import { listNeighborhoods } from '../../services/neighborhoods';
import { createRequest } from '../../services/requests';
import { EMPTY_GUIDED, addDays, buildDescription, wantedDay, whenReady, whenText, type GuidedDraft, type WhenChoice } from './pedidoGuiadoModel';

// The request in 3 decisions of plan SC-05 (ui_journeys.cliente): what, where, when, then one screen to confirm.
// The answers and the screen the person is on are kept for 24 hours (lib/useDraft.ts), so signing in on the way
// comes back to the confirmation. Sending is idempotent: the same request id is reused on a retry.

const ServiceGuess = lazy(() => import('../../components/cliente/ServiceGuess'));

const DRAFT_KEY = 'pedido-guiado';
const LAST_KEY = 'pedido-ultimo-bairro';
const SUGGESTIONS = 3;
const DISTRICTS_SHOWN = 8;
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

interface District {
  value: string;
  name: string;
  slug: string;
}

const PedidoGuiado: React.FC<{ servico: string | null }> = ({ servico }) => {
  const auth = useAuth();
  const navigate = useNavigate();
  const fromLink = findOccupation(servico);
  const [stored, setDraft, forget] = useDraft<GuidedDraft>(DRAFT_KEY, { ...EMPTY_GUIDED, occupationSlug: fromLink?.slug ?? '' });
  // The service of the link goes over an older draft: what was said about another service leaves with it
  const draft: GuidedDraft =
    fromLink && stored.occupationSlug !== fromLink.slug
      ? { ...EMPTY_GUIDED, neighborhood: stored.neighborhood, when: stored.when, day: stored.day, period: stored.period, name: stored.name, occupationSlug: fromLink.slug }
      : stored;
  const [lastDistrict, setLastDistrict] = useDraft<string>(LAST_KEY, '', 365 * 24 * 60 * 60 * 1000);
  // "Conte com suas palavras" of another search brings the phrase here
  const [query, setQuery] = useState(() => {
    const brought = readRequestDraft().description;
    return draft.phrase || (typeof brought === 'string' ? brought : '');
  });
  const [districtQuery, setDistrictQuery] = useState('');
  const [error, setError] = useState<unknown>(null);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const sending = useRef(false);
  // Set once the request exists: a second tap that lands before the next screen opens sends nothing
  const sent = useRef(false);
  const update = (changes: Partial<GuidedDraft>) => setDraft({ ...draft, ...changes });

  // A link with ?servico= answers the first question
  const occupationSlug = fromLink?.slug ?? draft.occupationSlug;
  const occupation = findOccupation(occupationSlug);

  const lexical = useLexicalEngine('cliente');
  const { prime } = lexical;
  const openedWithPhrase = useRef(query.trim() !== '');
  useEffect(() => {
    if (openedWithPhrase.current) prime();
  }, [prime]);
  const matches = useMemo(
    () => searchCatalog(query, SUGGESTIONS, lexical.engine).flatMap(match => match.items).slice(0, SUGGESTIONS),
    [query, lexical.engine],
  );
  const typed = query.trim().length >= 2;
  const ride = lexical.engine?.isRide(query) ?? false;

  const remote = useAsync(listNeighborhoods, 'pedido-guiado-bairros');
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const pilotSetting = settings.data?.pilotNeighborhoods;
  const [served, outside] = useMemo((): [District[], District[]] => {
    const pilot = pilotSetting ?? [];
    const all = (remote.data ?? []).map(n => ({ value: n.id, name: n.name, slug: n.slug }));
    const inPilot = pilot.length > 0 ? all.filter(n => pilot.includes(n.slug)) : all;
    // A setting that matches nothing (a typo) must not empty the list
    return inPilot.length > 0 && pilot.length > 0 ? [inPilot, all.filter(n => !pilot.includes(n.slug))] : [all, []];
  }, [remote.data, pilotSetting]);
  const district = served.find(n => n.value === draft.neighborhood);
  const shownDistricts = useMemo(() => {
    const needle = foldText(districtQuery.trim());
    const filtered = needle ? served.filter(n => foldText(n.name).includes(needle)) : served;
    const last = served.find(n => n.value === lastDistrict);
    const chosen = district && !filtered.slice(0, DISTRICTS_SHOWN).includes(district) ? [district] : [];
    const head = [...chosen, ...(last && !needle && last !== district ? [last] : [])];
    return [...head, ...filtered.filter(n => !head.includes(n))].slice(0, DISTRICTS_SHOWN);
  }, [served, districtQuery, lastDistrict, district]);

  const today = todayInSaoPaulo();
  const signedIn = auth.isAuthenticated && !!auth.authUser;
  const askName = signedIn && !auth.profile?.full_name;

  // Plan SC-12: the price range of who can be called now. "Agora" is offered only when there is someone.
  const callKey = settings.data?.callNowEnabled && occupation && district ? `${occupation.slug}:${district.value}` : null;
  const callable = useAsync(
    () => (callKey && occupation && district ? callNowRange(occupation.slug, district.value).catch(() => null) : Promise.resolve(null)),
    `chamar-agora:${callKey ?? ''}`,
  );
  const now = draft.when === 'now';
  const urgent = now || draft.when === 'asap';
  const range = callable.data ?? null;

  // Plan SC-11: who can be booked at once for these answers. Without anyone, the request goes on as always.
  const asked = wantedDay(draft, today);
  const instantKey =
    settings.data?.instantBookingEnabled && !now && occupation && district && asked ? [occupation.slug, district.value, asked, draft.when, draft.period].join(':') : null;
  const instant = useAsync(
    () =>
      instantKey && occupation && district && asked
        ? findInstant(occupation.slug, district.value, asked, draft.when === 'asap' ? 'qualquer' : draft.period, draft.when === 'asap')
        : Promise.resolve([] as InstantOption[]),
    `na-hora:${instantKey ?? ''}`,
  );
  const offered = instantKey !== null && draft.proposalsFor !== instantKey && (!instant.data || instant.data.length > 0);
  const picked = offered && draft.instant?.key === instantKey ? draft.instant : null;
  const pickedOption = instant.data?.find(option => option.service_id === picked?.serviceId);
  const pickedSlot = pickedOption?.slots.find(slot => slot.start.toISOString() === picked?.start);
  const [booking, setBooking] = useState(false);

  /** What both ways of finishing share: signed in, online, one at a time, the name saved. */
  const submit = async (run: (clientId: string) => Promise<string>, onError?: () => void): Promise<boolean> => {
    if (!signedIn) {
      // The draft keeps this screen: coming back from /entrar opens the confirmation
      navigate(`/entrar?next=${encodeURIComponent(fromLink ? `/pedido?servico=${fromLink.slug}` : '/pedido')}`);
      return false;
    }
    if (sending.current || sent.current || !auth.authUser || !district) return false;
    if (navigator.onLine === false) {
      setError(new AppError('offline'));
      return false;
    }
    const clientId = auth.authUser.id;
    sending.current = true;
    setError(null);
    try {
      if (askName && draft.name.trim()) {
        await updateProfile(clientId, { full_name: draft.name.trim(), phone: auth.profile?.phone ?? null });
        auth.refreshProfile?.();
      }
      const path = await run(clientId);
      sent.current = true;
      setLastDistrict(district.value);
      forget();
      clearDraft(`${DRAFT_KEY}:passo`);
      clearRequestDraft();
      navigate(path);
      return true;
    } catch (err) {
      setError(err);
      onError?.();
      return false;
    } finally {
      sending.current = false;
    }
  };

  const book = async () => {
    if (!pickedOption || !pickedSlot || !occupation || !district) return;
    setBooking(true);
    await submit(
      async () => {
        const id = await bookDirect({
          providerId: pickedOption.provider_id,
          serviceId: pickedOption.service_id,
          period: pickedSlot,
          instantPriceCents: pickedOption.price_cents,
          neighborhoodId: district.value,
          notes: buildDescription(draft, occupation.name, district.name, today),
        });
        trackStep('pedido', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
        return `/atendimentos/${id}`;
      },
      () => {
        // The hour may be gone or the price may have changed: back to the list, read again
        update({ instant: null });
        instant.reload();
      },
    );
    setBooking(false);
  };

  const send = () =>
    submit(async clientId => {
      if (!occupation || !district || !asked) throw new AppError('invalid_input');
      const description = buildDescription(draft, occupation.name, district.name, today);
      const answers = [occupation.slug, district.value, description, asked, draft.when, draft.period];
      const key = JSON.stringify([clientId, answers]);
      if (attempt.current?.key !== key) attempt.current = { key, id: pendingRequestId(clientId, answers) };
      const requestId = attempt.current.id;
      const request = await createRequest({
        clientId,
        requestId,
        occupationSlug: occupation.slug,
        neighborhoodId: district.value,
        description,
        preferredDates: whenText(draft, today),
        urgent,
        wantedDay: asked,
        wantedPeriod: urgent ? null : draft.period,
      });
      clearPendingRequestId(clientId, requestId);
      attempt.current = null;
      if (!now || !range) return `/pedidos/${request.id}`;
      // The request exists already: when the call does not go out, its screen says so and it waits for proposals
      const told = await callNow(request.id, range.price_max_cents).catch(() => 0);
      return `/pedidos/${request.id}${told > 0 ? '' : '?chamada=nao'}`;
    });

  const whatStep: FlowStep = {
    id: 'oque',
    title: t.oQue,
    canContinue: !!occupation,
    content: (
      <div className="space-y-4">
        <input
          id="pedido-oque"
          type="text"
          aria-label={t.oQue}
          autoComplete="off"
          enterKeyHint="next"
          placeholder={t.oQueAjuda}
          className={simpleInput}
          value={query}
          onFocus={lexical.prime}
          onChange={e => {
            setQuery(e.target.value);
            update({ phrase: e.target.value, occupationSlug: '', question: undefined });
          }}
        />
        {matches.length > 0 && (
          <Chips
            legend={t.oQueLegenda}
            options={matches.map(item => ({ value: item.slug, label: item.name }))}
            value={occupation?.slug ?? null}
            onChange={slug => update({ occupationSlug: slug, phrase: query, question: undefined })}
          />
        )}
        {occupation && (
          <p role="status" className="text-base font-medium text-gray-800">
            {t.entendi(occupation.name)}
          </p>
        )}
        {typed && matches.length === 0 && !lexical.loading && <p className="text-base text-gray-700">{t.semResultado}</p>}
        {features.aiAssistInBuild && auth.authUser && lexical.engine && typed && !occupation && !ride && !lexical.engine.isSure(query) && (
          <Suspense fallback={null}>
            <ServiceGuess
              accountId={auth.authUser.id}
              phrase={query}
              onPick={(slug, question) => update({ occupationSlug: slug, phrase: query, question })}
            />
          </Suspense>
        )}
        {lexical.on && typed && !occupation && (
          <Suspense fallback={null}>
            <SearchExits query={query} ride={ride} empty={matches.length === 0 && !lexical.loading} onDescribe={null} />
          </Suspense>
        )}
      </div>
    ),
  };

  const whereStep: FlowStep = {
    id: 'onde',
    title: t.onde,
    canContinue: !!district,
    content: (
      <div className="space-y-4">
        <input
          id="pedido-onde"
          type="text"
          aria-label={t.onde}
          autoComplete="off"
          placeholder={t.ondeAjuda}
          className={simpleInput}
          value={districtQuery}
          onChange={e => setDistrictQuery(e.target.value)}
        />
        {remote.loading && !remote.data ? (
          <p role="status" className="text-base text-gray-600">
            {t.carregandoBairros}
          </p>
        ) : shownDistricts.length > 0 ? (
          <Chips
            legend={t.ondeLegenda}
            hideLegend
            options={shownDistricts.map(n => ({ value: n.value, label: n.value === lastDistrict ? `${n.name} · ${t.ultimo}` : n.name }))}
            value={district?.value ?? null}
            onChange={value => update({ neighborhood: value })}
          />
        ) : (
          <p className="text-base text-gray-700">{t.semBairro}</p>
        )}
        <ErrorAlert error={remote.error} />
        {outside.length > 0 && <PilotWaitlist options={outside} occupationSlug={occupation?.slug ?? null} userId={auth.authUser?.id ?? null} />}
        <CityInterest />
      </div>
    ),
  };

  const whenStep: FlowStep = {
    id: 'quando',
    title: t.quando,
    canContinue: whenReady(draft, today),
    content: (
      <div className="space-y-4">
        <Chips
          legend={t.quandoLegenda}
          hideLegend
          options={[
            ...(range ? [{ value: 'now', label: chamarAgora.opcao }] : []),
            ...(Object.keys(t.dias) as (keyof typeof t.dias)[]).map(value => ({ value, label: t.dias[value] })),
          ]}
          value={draft.when || null}
          onChange={value => update({ when: value as WhenChoice })}
        />
        {draft.when === 'day' && (
          <div>
            <label htmlFor="pedido-dia" className="mb-1 block text-base font-medium text-gray-800">
              {t.diaEscolhido}
            </label>
            <input id="pedido-dia" type="date" min={today} className={simpleInput} value={draft.day} onChange={e => update({ day: e.target.value })} />
          </div>
        )}
        {draft.when && !urgent && (
          <Chips
            legend={t.periodoLegenda}
            options={(Object.keys(t.periodos) as GuidedDraft['period'][]).map(value => ({ value, label: t.periodos[value] }))}
            value={draft.period}
            onChange={value => update({ period: value as GuidedDraft['period'] })}
          />
        )}
      </div>
    ),
  };

  const nameField = askName && (
    <div>
      <label htmlFor="pedido-nome" className="mb-1 block text-base font-medium text-gray-800">
        {t.nome}
      </label>
      <input id="pedido-nome" className={simpleInput} autoComplete="name" value={draft.name} onChange={e => update({ name: e.target.value })} />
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
          <ErrorAlert error={error} />
          <Button variant="simple" disabled={booking || auth.loading} onClick={() => void book()}>
            {booking ? naHora.agendando : signedIn ? naHora.agendar : naHora.entrarAgendar}
          </Button>
          <Button variant="simpleSecondary" disabled={booking} onClick={() => update({ instant: null })}>
            {naHora.outro}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <ErrorAlert error={error} />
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

  const confirmStep: FlowStep = offered ? instantStep : {
    id: 'confirmar',
    title: now && range ? chamarAgora.confirmar : t.confirmar,
    canContinue: !!occupation && !!district && whenReady(draft, today) && !auth.loading && !(now && callable.loading),
    content: (
      <div className="space-y-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-xl bg-gray-50 p-4 text-base">
          <dt className="text-gray-600">{t.resumo.servico}</dt>
          <dd className="font-medium text-gray-800">{occupation?.name}</dd>
          <dt className="text-gray-600">{t.resumo.bairro}</dt>
          <dd className="font-medium text-gray-800">{district?.name}</dd>
          <dt className="text-gray-600">{t.resumo.quando}</dt>
          <dd className="font-medium text-gray-800">{whenText(draft, today)}</dd>
        </dl>
        {now && !callable.loading && (
          <div className="space-y-1 text-base text-gray-800">
            {range && <p className="text-lg font-bold">{chamarAgora.faixa(formatCents(range.price_min_cents), formatCents(range.price_max_cents))}</p>}
            <p>{range ? chamarAgora.comoFunciona : chamarAgora.semNinguem}</p>
          </div>
        )}
        <div>
          <label htmlFor="pedido-mais" className="mb-1 block text-base font-medium text-gray-800">
            {draft.question ? `${draft.question} (opcional)` : t.mais}
          </label>
          <textarea
            id="pedido-mais"
            className={`${simpleInput} min-h-24`}
            maxLength={1500}
            aria-describedby="pedido-mais-ajuda"
            value={draft.details}
            onChange={e => update({ details: e.target.value })}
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
        <ErrorAlert error={error} />
      </div>
    ),
  };

  const onStep = useCallback(
    (id: string, phase: StepPhase) => trackStep('pedido', id as JourneyStep<'pedido'>, phase, { hasAccount: signedIn, uiVersion: 'nova' }),
    [signedIn],
  );
  const steps = fromLink ? [whereStep, whenStep, confirmStep] : [whatStep, whereStep, whenStep, confirmStep];
  const flow = (
    <StepFlow
      steps={steps}
      onFinish={send}
      finishLabel={now && range ? (signedIn ? chamarAgora.chamar : chamarAgora.entrarChamar) : signedIn ? t.enviar : t.entrarEnviar}
      draftKey={DRAFT_KEY}
      track={{ journey: 'pedido', hasAccount: signedIn, onStep }}
    />
  );

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-6">
      <h1 className="text-base font-semibold text-primary">{t.titulo}</h1>
      {signedIn && auth.authUser ? <TermsGate userId={auth.authUser.id}>{flow}</TermsGate> : flow}
    </div>
  );
};

export default PedidoGuiado;
