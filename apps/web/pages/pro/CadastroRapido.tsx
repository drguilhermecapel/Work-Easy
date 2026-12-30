import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { findActiveOccupation, findOccupation } from '../../catalog';
import { RIDE_DRIVERS } from '../../catalog/rideDrivers.mjs';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import TermsGate from '../../components/TermsGate';
import DistrictField from '../../components/address/DistrictField';
import CreatingRegistration from '../../components/pro/CreatingRegistration';
import ClosedServicesNote from '../../components/pro/ClosedServicesNote';
import OtherServicesField from '../../components/pro/OtherServicesField';
import RegistryField from '../../components/pro/RegistryField';
import WhatYouDoField from '../../components/pro/WhatYouDoField';
import WorkerListCard from '../../components/pro/WorkerListCard';
import { WORKER_DRAFT } from '../../components/pro/cadastro/registration';
import LinkButton from '../../components/ui/LinkButton';
import StepFlow, { type FlowStep } from '../../components/ui/StepFlow';
import { simpleInput } from '../../components/ui/classes';
import { useLateNotice } from '../../components/ui/useLateNotice';
import { simpleScope } from '../../components/ui/simpleScope';
import { loadPublicSettings } from '../../config/features';
import { LAUNCH_CELL } from '../../config/launchCell';
import { useAuth } from '../../contexts/AuthContext';
import { falha } from '../../copy/comum/falha';
import { kit } from '../../copy/comum/kit';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { toAppError } from '../../lib/errors';
import { formatPhoneBR } from '../../lib/phone';
import { useAsync } from '../../lib/useAsync';
import { useWhenHere } from '../../lib/whenHere';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { clearDraft, readDraft, useDraft, writeDraft } from '../../lib/useDraft';
import { updateProfile } from '../../services/account';
import { listNeighborhoods } from '../../services/neighborhoods';
import {
  getPolicies,
  joinWorkerWaitlist,
  leaveWorkerWaitlist,
  myWorkerWaitlist,
  startProvider,
  type WorkerWaitlistEntry,
} from '../../services/providers';
import { EMPTY_WORKER, checkWorker, isOpenFor, type WorkerDraft } from './cadastroRapidoModel';

// Plan QT-02: what the person does, where, the name and the phone, one question per screen, that
// a visitor answers before signing in. Back from there the answers create the registration by themselves and the first
// document opens. Outside the launch cell it keeps a place in the waiting list and asks for no document.

const DRAFT_KEY = WORKER_DRAFT;
/** Where StepFlow keeps the question the person is on. */
const STEP_KEY = `${DRAFT_KEY}:passo`;
/** How long the next question waits to know whether the occupation asks for a registry. */
const REGISTRY_WAIT_MS = 4000;

interface ScreenState {
  /** The question of this entry of the history (StepFlow). */
  passo?: string;
  /** Left by the sign-in, whatever its value: the person comes from there. */
  entrou?: boolean;
  /** The answers of the waiting list are being changed: an entry of its own, so the phone's Back returns to the list. */
  mudando?: boolean;
}

const CadastroRapido: React.FC<{ onCreated?: () => void }> = ({ onCreated }) => {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const here = { pathname: location.pathname, search: location.search };
  const screen = (location.state ?? {}) as ScreenState;
  const userId = auth.authUser?.id ?? null;
  const [stored, setDraft, forget] = useDraft<WorkerDraft>(DRAFT_KEY, EMPTY_WORKER);
  // The letters of a district not chosen yet: a reload brings them back
  const [districtText, setDistrictText, forgetDistrictText] = useDraft<string>(`${DRAFT_KEY}:onde`, '');
  const [resumed] = useState(() => readDraft<string>(STEP_KEY));
  // The occupation of a service page's link goes over an older draft, once per link
  const linked = findActiveOccupation(params.get('ocupacao'))?.slug ?? '';
  const fresh = linked !== '' && stored.fromLink !== linked;
  const draft: WorkerDraft = fresh
    ? { ...stored, phrase: '', occupationSlug: linked, registryNumber: '', registryUf: '', fromLink: linked, signingIn: false }
    : stored;
  // Any change is made here, with the button on the screen: nothing is sent by itself after it
  const update = (changes: Partial<WorkerDraft>) => setDraft({ ...draft, signingIn: false, ...changes });

  const [error, setError] = useState<unknown>(null);
  const [stage, setStage] = useState<'creating' | 'created' | null>(null);
  const sending = useRef(false);
  const page = useRef<HTMLDivElement>(null);
  const whenHere = useWhenHere();
  const late = useLateNotice();
  // The waiting list: what this screen itself saved or removed goes ahead of what was read when it opened
  const [saved, setSaved] = useState<WorkerWaitlistEntry | null>();
  const [leaving, setLeaving] = useState(false);
  // A visitor who answered and then signed in goes on with those answers, not with an older place in the list
  const [answersFirst, setAnswersFirst] = useState(draft.signingIn);

  const occupation = findActiveOccupation(draft.occupationSlug);
  const slug = occupation?.slug ?? '';
  // The same words of the door ("Dirigir / Ainda não abriu"): nobody registers as a driver while no ride is taken
  const rides = useRideNetwork();
  const closedRide = RIDE_DRIVERS.has(slug) && !rides.open;
  // The first answer of the rides has not arrived: nothing is said about them yet
  const ridesLoading = closedRide && rides.loading;
  const districts = useAsync(listNeighborhoods, 'cadastro-bairros');
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const waiting = useAsync(async () => (userId ? myWorkerWaitlist() : null), userId ?? 'visitante');
  const policy = useAsync(() => getPolicies(slug ? [slug] : []), slug);

  // The registry is a question of its own: the next one waits a little to know whether it is that one
  const [gaveUp, setGaveUp] = useState('');
  const asking = slug !== '' && policy.loading;
  const knowsRegistry = !asking || gaveUp === slug;
  // Still on the first question when the rule arrived: it can be asked right after it, no page turns under anybody
  if (gaveUp && !asking && (screen.passo ?? resumed ?? 'oque') === 'oque') setGaveUp('');
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setGaveUp(slug), REGISTRY_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [asking, slug]);

  const featured = settings.data?.featuredOccupations ?? [];
  const all = districts.data ?? [];
  const isOpen = (answer: Pick<WorkerWaitlistEntry, 'occupationSlug'>): boolean => !answer.occupationSlug || isOpenFor(answer.occupationSlug, featured);

  const home = all.find(n => n.id === draft.neighborhoodId);
  const open = isOpen({ occupationSlug: slug });
  const requirement = policy.data?.[slug];
  // The policy did not answer in time and the database refused the registration without the registry. One that arrives
  // after the wait asks nothing by itself: the page would turn while the person answers the next question
  const [refused, setRefused] = useState('');
  // For an occupation that has not opened there is only the waiting list, which asks for no registry
  const asksRegistry =
    slug !== '' && ((requirement?.requiresRegistry === true && gaveUp !== slug) || refused === slug) && isOpenFor(slug, featured);
  // Only with a registration in sight: the waiting list keeps one service. Not before the owner's list arrives, or the
  // question could vanish while the person answers it
  const asksOthers = !!settings.data && open && !closedRide;
  // By today's names: two that were merged are one, and it may be the main one
  const others = [...new Set((draft.others ?? []).map(item => findActiveOccupation(item)?.slug))]
    .filter((item): item is string => !!item && item !== slug);
  const name = draft.name ?? auth.profile?.full_name ?? '';
  const phone = draft.phone ?? formatPhoneBR(auth.profile?.phone);
  const missing = checkWorker({ ...draft, name, phone, occupation: !!occupation, district: !!home }, asksRegistry);
  // The answers decide between a registration and the waiting list: wait for what tells one from the other
  const ready = !!settings.data && !!districts.data && knowsRegistry && !ridesLoading;

  const startOver = () => {
    setDraft({ ...EMPTY_WORKER, fromLink: linked });
    clearDraft(STEP_KEY);
  };

  const send = async (byItself = false) => {
    if (sending.current || !userId || !occupation || !home) return;
    sending.current = true;
    setError(null);
    if (byItself) setStage('creating');
    // On the device before anything is sent: neither a reload nor another visit sends it by itself again
    writeDraft<WorkerDraft>(DRAFT_KEY, { ...draft, signingIn: false });
    try {
      // The registration has a name of its own; the waiting list keeps it only in the profile
      const accountName = auth.profile?.full_name;
      const keepsName = !accountName || (!open && accountName !== name);
      await updateProfile(userId, { phone, ...(keepsName ? { full_name: name } : {}) });
      const answer: WorkerWaitlistEntry = { occupationSlug: slug, neighborhoodId: home.id, coverage: draft.coverage };
      if (open) {
        await startProvider({
          displayName: name,
          occupation: slug,
          neighborhoodId: home.id,
          coverage: draft.coverage,
          others,
          // Also when the rule came too late to ask for it: what was typed is of this occupation, another one empties it
          ...(draft.registryNumber.trim() && draft.registryUf ? { registryNumber: draft.registryNumber, registryUf: draft.registryUf } : {}),
        });
        setStage('created');
        onCreated?.();
        // The entry of the last question is the one of the documents now: Back takes it as such (Cadastro.tsx)
        whenHere(() => navigate(here, { replace: true, state: null }));
      } else {
        await joinWorkerWaitlist(answer);
        setSaved(answer);
        setAnswersFirst(false);
        // Not over the screen the person went to in the meantime
        whenHere(() => navigate(here, { replace: true, state: null }));
      }
      forget();
      forgetDistrictText();
      clearDraft(STEP_KEY);
      // The registration that appears here takes this screen's place (pages/pro/Cadastro.tsx)
      auth.refreshProfile?.();
    } catch (err) {
      late.failed(falha.oQue.cadastro, err);
      // Only a sending by itself has something to put back. After a tap, the person may have corrected an answer meanwhile
      if (byItself) update({});
      setStage(null);
      // The question of the registry opens, and says by itself what is missing
      if (toAppError(err).code === 'registry_required' && !asksRegistry) setRefused(slug);
      else setError(err);
    } finally {
      sending.current = false;
    }
  };

  // Never the end of the journey: it is measured when the documents are sent (pages/pro/CadastroDocumentos.tsx)
  const finish = async () => {
    if (userId) {
      await send();
    } else {
      update({ signingIn: true });
      navigate(`/entrar?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
    }
    return false;
  };

  const leave = async () => {
    setLeaving(true);
    setError(null);
    try {
      await leaveWorkerWaitlist();
      setSaved(null);
      startOver();
    } catch (err) {
      setError(err);
    } finally {
      setLeaving(false);
    }
  };

  /** Opens the answers of the list to be changed, at the given question. */
  const edit = (kept: WorkerWaitlistEntry, question: string) => {
    update({ ...kept, phrase: '', neighborhoodKnown: undefined, ...(kept.occupationSlug !== slug ? { registryNumber: '', registryUf: '' } : {}) });
    navigate(here, { state: { passo: question, mudando: true } satisfies ScreenState });
  };

  const backToList = () => {
    setError(null);
    setAnswersFirst(false);
    navigate(here, { replace: true, state: null });
  };

  const entry = !userId ? null : saved === undefined ? waiting.data : saved;
  const showsList = !!entry && !screen.mudando && !answersFirst;
  const entryName = entry ? findOccupation(entry.occupationSlug)?.name ?? entry.occupationSlug : '';

  const cameBack = screen.entrou !== undefined;
  const exit = () => {
    if (entry) backToList();
    // The entry before this one may be the sign-in, which would send the person straight back here
    else if (!cameBack && (window.history.state as { idx?: number } | null)?.idx) navigate(-1);
    else navigate('/para-profissionais');
  };

  const asked = screen.passo ?? resumed ?? 'oque';
  const onFirst = !occupation || asked === 'oque';

  // What had the focus is gone, and the screen is still the same
  const toTitle = () => page.current?.querySelector<HTMLElement>('h2')?.focus();
  const retryDistricts = () => {
    districts.reload();
    toTitle();
  };

  const noDistricts = !!districts.error && !districts.data;
  const notYet = districts.error ? t.tenteDeNovo : t.aindaCarregando;
  const closedNotice = (
    <div role="status">
      {!open && occupation && home && (
        <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-base text-amber-900">
          <p className="font-semibold">{t.esperaTitulo}</p>
          <p>{t.esperaTexto(occupation.name)}</p>
          <p>{t.esperaSemDocumento}</p>
        </div>
      )}
    </div>
  );
  const districtsFailed = <ErrorAlert error={districts.error} withAction onRetry={retryDistricts} />;

  const steps: FlowStep[] = [
    {
      id: 'oque',
      title: t.oQue,
      canContinue: !missing.oque && !closedRide,
      missing: missing.oque ?? (closedRide ? t.semCorridas : undefined),
      content: ({ next, missingId }) => (
        <WhatYouDoField
          id="trab-oque"
          phrase={draft.phrase}
          value={slug}
          shortcuts={featured.length > 0 ? featured : LAUNCH_CELL.occupations}
          missingId={missingId}
          closed={closedRide ? t.semCorridas : undefined}
          onChange={(phrase, occupationSlug) =>
            update({ phrase, occupationSlug, ...(occupationSlug !== slug ? { registryNumber: '', registryUf: '' } : {}) })
          }
          onPick={() => { if (!closedRide) next(); }}
        />
      ),
    },
    ...(asksRegistry
      ? [
          {
            id: 'registro',
            title: t.registro,
            canContinue: !missing.registro && !missing.estado,
            missing: missing.registro ?? missing.estado,
            content: ({ missingId }) => (
              <RegistryField
                id="trab-registro"
                name={requirement?.registryName || requirement?.regulatorBody || ''}
                number={draft.registryNumber}
                uf={draft.registryUf}
                missingId={missingId}
                onNumber={registryNumber => update({ registryNumber })}
                onUf={registryUf => update({ registryUf })}
              />
            ),
          } satisfies FlowStep,
        ]
      : []),
    ...(asksOthers
      ? [
          {
            id: 'outros',
            title: t.outros,
            content: (
              <div className="space-y-4">
                <p className="text-base text-gray-700">{t.outrosAjuda}</p>
                <OtherServicesField id="trab-outros" main={slug} value={others} withoutRegistry onChange={next => update({ others: next })} />
                <ClosedServicesNote services={others} featured={featured} />
              </div>
            ),
          } satisfies FlowStep,
        ]
      : []),
    {
      id: 'onde',
      title: t.onde,
      // Answered before, with the list still on its way: the last question waits for it
      canContinue: districts.data ? !missing.onde : draft.neighborhoodId !== '',
      missing: districts.data ? missing.onde : notYet,
      content: ({ next, missingId }) => (
        <div className="space-y-4">
          {noDistricts && districtsFailed}
          {/* Only hidden, so that what was typed is there when the list arrives */}
          <div hidden={noDistricts}>
            <DistrictField
              id="trab-onde"
              label={t.onde}
              hideLabel
              districts={districts.data}
              value={draft.neighborhoodId}
              known={draft.neighborhoodKnown}
              // With the list missing, the line speaks of "Tentar de novo"
              messageId={noDistricts ? undefined : missingId}
              initialText={districtText}
              onText={setDistrictText}
              onChange={(neighborhoodId, neighborhoodKnown) => update({ neighborhoodId, neighborhoodKnown })}
              // A service that has not opened stays on the screen, with what that means
              onPick={() => {
                if (open) next();
                else toTitle();
              }}
            />
          </div>
          {/* Where there are no requests yet, what that means takes the place of the help */}
          {open && <p className="text-base text-gray-700">{t.ondeAjuda}</p>}
          {closedNotice}
        </div>
      ),
    },
    {
      id: 'nome',
      title: t.nome,
      canContinue: !missing.nome,
      missing: missing.nome,
      content: ({ missingId }) => (
        <div>
          <input
            id="trab-nome"
            type="text"
            aria-label={t.nome}
            aria-invalid={missingId ? true : undefined}
            aria-describedby={`trab-nome-dica ${missingId ?? ''}`.trim()}
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={120}
            className={simpleInput}
            value={name}
            onChange={e => update({ name: e.target.value })}
          />
          <p id="trab-nome-dica" className="mt-2 text-base text-gray-700">{t.nomeAjuda}</p>
        </div>
      ),
    },
    {
      id: 'celular',
      title: t.celular,
      canContinue: !missing.celular && ready,
      missing: missing.celular ?? notYet,
      content: ({ missingId }) => (
        <div className="space-y-4">
          <div>
            <input
              id="trab-celular"
              type="tel"
              inputMode="tel"
              aria-label={t.celular}
              aria-invalid={missingId && missing.celular ? true : undefined}
              aria-describedby={`trab-celular-dica ${missingId ?? ''}`.trim()}
              autoComplete="tel-national"
              placeholder={t.celularExemplo}
              className={simpleInput}
              value={phone}
              onChange={e => update({ phone: e.target.value })}
            />
            <p id="trab-celular-dica" className="mt-2 text-base text-gray-700">{t.celularAjuda}</p>
          </div>
          {closedNotice}
          {entry && (
            <div className="text-base text-gray-800">
              <p>{t.jaNaLista(entryName)}</p>
              <LinkButton className="text-base" onClick={backToList}>{t.voltarLista}</LinkButton>
            </div>
          )}
          {districtsFailed}
          <ErrorAlert error={error} />
          {!userId && <p className="text-base text-gray-700">{t.entrarAviso}</p>}
        </div>
      ),
    },
  ];

  // Only who comes from the sign-in with the answers given before it: a plain visit never sends anything
  const goesOn = !!userId && cameBack && draft.signingIn;
  // The link already answered the first question; "Voltar" still opens it
  const linkStarts = fresh && !screen.passo;
  let view: 'criando' | 'espera' | 'lista' | 'perguntas';
  if (stage || (goesOn && ready && open && !closedRide && Object.keys(missing).length === 0)) view = 'criando';
  else if ((goesOn && !ready && !districts.error) || (userId && waiting.loading && !waiting.data)) view = 'espera';
  else if (showsList) view = settings.data && (districts.data || districts.error) ? 'lista' : 'espera';
  else view = linkStarts || (!onFirst && (!knowsRegistry || ridesLoading)) ? 'espera' : 'perguntas';

  // The page keeps its own focus when it opens. Then whatever takes the place of something else here starts from its
  // title, as StepFlow does from one question to the next
  const shown = useRef(false);
  useEffect(() => {
    if (view === 'espera') return;
    if (shown.current) toTitle();
    shown.current = true;
  }, [view]);

  let body: React.ReactNode;
  if (view === 'criando') {
    body = (
      <CreatingRegistration
        start={stage === 'created' ? undefined : () => void send(true)}
        created={stage === 'created'}
        onGoOn={() => auth.refreshProfile?.()}
      />
    );
  } else if (view === 'espera') {
    body = (
      <>
        <PageStatus />
        {linkStarts && !settings.loading && <Navigate to={here} replace state={{ ...screen, passo: asksOthers ? 'outros' : 'onde' } satisfies ScreenState} />}
      </>
    );
  } else if (view === 'lista' && entry) {
    const district = all.find(n => n.id === entry.neighborhoodId)?.name ?? '';
    const opened = district !== '' && isOpen(entry) && (rides.open || !RIDE_DRIVERS.has(entry.occupationSlug));
    body = (
      <WorkerListCard
        occupation={entryName}
        district={district}
        opened={opened}
        busy={leaving}
        error={error}
        districtsError={districts.error}
        onRetry={retryDistricts}
        onChange={() => edit(entry, opened ? 'celular' : 'oque')}
        onLeave={() => void leave()}
      />
    );
  } else {
    body = (
      <>
        {onFirst && !entry && <p className="text-base text-gray-700">{t.abertura(steps.length)}</p>}
        <ErrorAlert error={saved === undefined ? waiting.error : null} withAction onRetry={waiting.reload} />
        <StepFlow
          steps={steps}
          onFinish={finish}
          finishLabel={!userId ? kit.next : open ? t.criar : t.entrarNaLista}
          draftKey={DRAFT_KEY}
          track={{ journey: 'cadastro', hasAccount: !!userId }}
          onExit={exit}
        />
      </>
    );
  }

  return (
    <div ref={page} className={`mx-auto max-w-xl space-y-4 px-4 py-6 ${simpleScope}`}>
      <h1 className="text-base font-semibold text-primary">{t.titulo}</h1>
      {userId ? <TermsGate userId={userId}>{body}</TermsGate> : body}
    </div>
  );
};

export default CadastroRapido;
