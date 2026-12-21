import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import FieldError from '../../components/FieldError';
import PageStatus from '../../components/PageStatus';
import TermsGate from '../../components/TermsGate';
import WhatYouDoField from '../../components/pro/WhatYouDoField';
import WhereYouWorkField from '../../components/pro/WhereYouWorkField';
import ActionBar from '../../components/ui/ActionBar';
import Button from '../../components/ui/Button';
import LinkButton from '../../components/ui/LinkButton';
import Select from '../../components/ui/Select';
import { cardClassRoomy, simpleInput, simpleLabel } from '../../components/ui/classes';
import { loadPublicSettings } from '../../config/features';
import { LAUNCH_CELL } from '../../config/launchCell';
import { useAuth } from '../../contexts/AuthContext';
import { cidade } from '../../copy/cliente/cidade';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { trackStep } from '../../lib/journey';
import { formatPhoneBR } from '../../lib/phone';
import { useAsync } from '../../lib/useAsync';
import { useDraft } from '../../lib/useDraft';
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
import { EMPTY_WORKER, checkWorker, isOpenFor, servedDistricts, type WorkerDraft, type WorkerErrors, type WorkerField } from './cadastroRapidoModel';

// Plan QT-02 (ui_journeys.trabalho): name, what the person does, where and the phone, on one screen that a visitor
// fills before signing in. Outside the launch cell it keeps a place in the waiting list and asks for no document.

const DRAFT_KEY = 'cadastro-trabalho';
const FIELD_ID: Record<WorkerField, string> = {
  nome: 'trab-nome',
  oque: 'trab-oque',
  registro: 'trab-registro',
  estado: 'trab-estado',
  onde: 'trab-onde',
  celular: 'trab-celular',
};
const STATES = (Object.keys(cidade.estados) as Array<keyof typeof cidade.estados>).map(uf => ({ value: uf, label: cidade.estados[uf] }));

const CadastroRapido: React.FC<{ onCreated?: () => void }> = ({ onCreated }) => {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const userId = auth.authUser?.id ?? null;
  const [stored, setDraft, forget] = useDraft<WorkerDraft>(DRAFT_KEY, EMPTY_WORKER);
  // The occupation of a service page's link goes over an older draft, once per link
  const linked = findOccupation(params.get('ocupacao'))?.slug ?? '';
  const draft: WorkerDraft =
    linked && stored.fromLink !== linked
      ? { ...stored, phrase: '', occupationSlug: linked, registryNumber: '', registryUf: '', fromLink: linked }
      : stored;
  const startOver = () => setDraft({ ...EMPTY_WORKER, fromLink: linked });
  const [errors, setErrors] = useState<WorkerErrors>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const sending = useRef(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [joined, setJoined] = useState(false);
  // What this screen itself saved or removed, ahead of what was read when it opened
  const [saved, setSaved] = useState<WorkerWaitlistEntry | null>();

  useEffect(() => {
    trackStep('cadastro', 'jornada', 'start', { hasAccount: !!userId, uiVersion: 'nova' });
  }, [userId]);

  const districts = useAsync(listNeighborhoods, 'cadastro-bairros');
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const waiting = useAsync(async () => (userId ? myWorkerWaitlist() : null), userId ?? 'visitante');
  const policy = useAsync(() => getPolicies(draft.occupationSlug ? [draft.occupationSlug] : []), draft.occupationSlug);

  const pilot = settings.data?.pilotNeighborhoods ?? [];
  const featured = settings.data?.featuredOccupations ?? [];
  const isOpen = (answer: Pick<WorkerWaitlistEntry, 'occupationSlug' | 'neighborhoodId' | 'coverage'>): boolean => {
    const all = districts.data ?? [];
    const home = all.find(n => n.id === answer.neighborhoodId);
    return !home || !answer.occupationSlug || isOpenFor(answer.occupationSlug, servedDistricts(home, answer.coverage, all), pilot, featured, all);
  };
  const districtName = (id: string) => districts.data?.find(n => n.id === id)?.name ?? '';

  const update = (changes: Partial<WorkerDraft>, cleared: WorkerField[] = []) => {
    setDraft({ ...draft, ...changes });
    if (cleared.some(field => errors[field])) {
      setErrors(Object.fromEntries(Object.entries(errors).filter(([field]) => !cleared.includes(field as WorkerField))));
    }
  };

  const occupation = findOccupation(draft.occupationSlug);
  const home = districts.data?.find(n => n.id === draft.neighborhoodId);
  const open = isOpen(draft);
  const requirement = occupation ? policy.data?.[occupation.slug] : undefined;
  const asksRegistry = open && requirement?.requiresRegistry === true;
  const name = draft.name ?? auth.profile?.full_name ?? '';
  const phone = draft.phone ?? formatPhoneBR(auth.profile?.phone);
  // The answers decide between a registration and the waiting list: wait for what tells one from the other
  const loading = !settings.data || !districts.data || (!!occupation && policy.loading && !requirement);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current || loading) return;
    const found = checkWorker(
      { name, phone, occupation: !!occupation, district: !!home, registryNumber: draft.registryNumber, registryUf: draft.registryUf },
      asksRegistry,
    );
    setErrors(found);
    setError(null);
    const first = (Object.keys(found) as WorkerField[])[0];
    if (first) {
      const target = document.getElementById(FIELD_ID[first]);
      (target?.matches('input') ? target : target?.querySelector<HTMLElement>('button'))?.focus();
      return;
    }
    if (!userId) {
      setDraft({ ...draft, signingIn: true });
      navigate(`/entrar?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
      return;
    }
    if (!occupation || !home) return;
    sending.current = true;
    setBusy(true);
    try {
      // The registration has a name of its own; the waiting list keeps it only in the profile
      const accountName = auth.profile?.full_name;
      const keepsName = !accountName || (!open && accountName !== name);
      await updateProfile(userId, { phone, ...(keepsName ? { full_name: name } : {}) });
      const answer: WorkerWaitlistEntry = { occupationSlug: occupation.slug, neighborhoodId: home.id, coverage: draft.coverage };
      if (open) {
        await startProvider({
          displayName: name,
          occupation: occupation.slug,
          neighborhoodId: home.id,
          coverage: draft.coverage,
          ...(asksRegistry ? { registryNumber: draft.registryNumber, registryUf: draft.registryUf } : {}),
        });
        forget();
        onCreated?.();
      } else {
        await joinWorkerWaitlist(answer);
        setSaved(answer);
        setEditing(false);
        setJoined(true);
        startOver();
      }
      // The registration that appears here takes this screen's place (pages/pro/Cadastro.tsx)
      auth.refreshProfile?.();
    } catch (err) {
      setError(err);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      await leaveWorkerWaitlist();
      setJoined(false);
      setEditing(false);
      setSaved(null);
      startOver();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const edit = (entry: WorkerWaitlistEntry) => {
    setDraft({ ...draft, occupationSlug: entry.occupationSlug, neighborhoodId: entry.neighborhoodId, coverage: entry.coverage });
    setJoined(false);
    setEditing(true);
  };

  const backToList = () => {
    setErrors({});
    setError(null);
    setEditing(false);
    setJoined(true);
    startOver();
  };

  const entry = !userId ? null : saved === undefined ? waiting.data : saved;
  // A visitor who answered and then signed in goes on with those answers, not with an older place in the list
  const showsList = !!entry && !editing && !draft.signingIn;
  const entryName = entry ? findOccupation(entry.occupationSlug)?.name ?? entry.occupationSlug : '';
  const moveFocus = joined && showsList;
  useLayoutEffect(() => {
    if (moveFocus) listHeading.current?.focus();
  }, [moveFocus]);

  let body: React.ReactNode;
  if (userId && waiting.loading && !waiting.data) {
    body = <PageStatus />;
  } else if (showsList && ((!districts.data && !districts.error) || !settings.data)) {
    body = <PageStatus />;
  } else if (showsList && entry) {
    const where = districtName(entry.neighborhoodId);
    const opened = !!where && isOpen(entry);
    body = (
      <section aria-labelledby="trab-lista" className={`${cardClassRoomy} space-y-4`}>
        <h2 id="trab-lista" ref={listHeading} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold text-gray-800">
          <Clock size={20} className="shrink-0 text-primary" aria-hidden="true" /> {opened ? t.abriuTitulo : t.naListaTitulo}
        </h2>
        <p className="text-base text-gray-700">{opened ? t.abriuTexto(entryName, where) : t.naListaTexto(entryName, where)}</p>
        <ErrorAlert error={districts.error} withAction onRetry={districts.reload} />
        <ErrorAlert error={error} />
        <Button variant={opened ? 'simple' : 'simpleSecondary'} disabled={busy} onClick={() => edit(entry)}>
          {opened ? t.abriuBotao : t.mudar}
        </Button>
        <LinkButton className="text-base" disabled={busy} onClick={() => void leave()}>{t.sair}</LinkButton>
      </section>
    );
  } else {
    body = (
      <form onSubmit={submit} noValidate aria-label={t.titulo} className="space-y-6">
        <p className="text-base text-gray-700">{t.abertura}</p>
        <ErrorAlert error={saved === undefined ? waiting.error : null} withAction onRetry={waiting.reload} />
        {entry && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-gray-50 p-4 text-base text-gray-800">
            <p className="w-full">{t.jaNaLista(entryName)}</p>
            <LinkButton className="text-base" disabled={busy} onClick={backToList}>{t.voltarLista}</LinkButton>
            <LinkButton className="text-base" disabled={busy} onClick={() => void leave()}>{t.sair}</LinkButton>
          </div>
        )}
        <div>
          <label htmlFor={FIELD_ID.nome} className={simpleLabel}>{t.nome}</label>
          <input
            id={FIELD_ID.nome}
            className={simpleInput}
            autoComplete="name"
            maxLength={120}
            value={name}
            aria-invalid={errors.nome ? true : undefined}
            aria-describedby={`trab-nome-dica${errors.nome ? ' trab-nome-erro' : ''}`}
            onChange={e => update({ name: e.target.value }, ['nome'])}
          />
          <p id="trab-nome-dica" className="mt-1 text-base text-gray-600">{t.nomeAjuda}</p>
          {errors.nome && <FieldError id="trab-nome-erro">{errors.nome}</FieldError>}
        </div>

        <WhatYouDoField
          id={FIELD_ID.oque}
          phrase={draft.phrase}
          value={draft.occupationSlug}
          shortcuts={featured.length > 0 ? featured : LAUNCH_CELL.occupations}
          error={errors.oque}
          onChange={(phrase, slug) =>
            update(
              { phrase, occupationSlug: slug, ...(slug !== draft.occupationSlug ? { registryNumber: '', registryUf: '' } : {}) },
              ['oque', 'registro', 'estado'],
            )
          }
        />

        {asksRegistry && (
          <div className="space-y-4 rounded-xl bg-gray-50 p-4">
            <p className="text-base text-gray-700">{t.registroTexto(requirement?.registryName || requirement?.regulatorBody || '')}</p>
            <div>
              <label htmlFor={FIELD_ID.registro} className={simpleLabel}>{t.registroNumero}</label>
              <input
                id={FIELD_ID.registro}
                className={simpleInput}
                autoComplete="off"
                value={draft.registryNumber}
                aria-invalid={errors.registro ? true : undefined}
                aria-describedby={errors.registro ? 'trab-registro-erro' : undefined}
                onChange={e => update({ registryNumber: e.target.value }, ['registro'])}
              />
              {errors.registro && <FieldError id="trab-registro-erro">{errors.registro}</FieldError>}
            </div>
            <div id={FIELD_ID.estado}>
              <Select
                label={t.registroEstado}
                options={STATES}
                value={draft.registryUf || null}
                error={errors.estado}
                onChange={uf => update({ registryUf: uf }, ['estado'])}
              />
            </div>
          </div>
        )}

        <WhereYouWorkField
          id={FIELD_ID.onde}
          districts={districts.data}
          failed={!!districts.error}
          first={pilot.length > 0 ? pilot : LAUNCH_CELL.districts}
          value={draft.neighborhoodId}
          coverage={draft.coverage}
          error={errors.onde}
          onChange={neighborhoodId => update({ neighborhoodId }, ['onde'])}
          onCoverage={coverage => update({ coverage })}
        />
        <ErrorAlert error={districts.error} withAction onRetry={districts.reload} />

        <div>
          <label htmlFor={FIELD_ID.celular} className={simpleLabel}>{t.celular}</label>
          <input
            id={FIELD_ID.celular}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            className={simpleInput}
            placeholder={t.celularExemplo}
            value={phone}
            aria-invalid={errors.celular ? true : undefined}
            aria-describedby={`trab-celular-dica${errors.celular ? ' trab-celular-erro' : ''}`}
            onChange={e => update({ phone: e.target.value }, ['celular'])}
          />
          <p id="trab-celular-dica" className="mt-1 text-base text-gray-600">{t.celularAjuda}</p>
          {errors.celular && <FieldError id="trab-celular-erro">{errors.celular}</FieldError>}
        </div>

        <div role="status">
          {!open && occupation && home && (
            <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-base text-amber-900">
              <p className="font-semibold">{t.esperaTitulo}</p>
              <p>{t.esperaTexto(occupation.name, home.name)}</p>
              <p>{t.esperaSemDocumento}</p>
            </div>
          )}
        </div>
        {!userId && <p className="text-base text-gray-700">{t.entrarAviso}</p>}
        <ErrorAlert error={error} />
        <ActionBar>
          <Button type="submit" variant="simple" disabled={busy || loading}>
            {!userId ? t.entrar : open ? (busy ? t.criando : t.criar) : busy ? t.entrando : t.entrarNaLista}
          </Button>
        </ActionBar>
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-bold text-gray-800">{t.titulo}</h1>
      {userId ? <TermsGate userId={userId}>{body}</TermsGate> : body}
    </div>
  );
};

export default CadastroRapido;
