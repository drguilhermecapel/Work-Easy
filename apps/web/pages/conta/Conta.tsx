import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronRight, CircleHelp, Download, LogOut, ShieldCheck, Trash2, UserRound, type LucideIcon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { lazyPiece } from '../../lib/lazyPiece';
import { useAsync } from '../../lib/useAsync';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { downloadJson } from '../../lib/download';
import { clearPendingRequestId, clearRequestDraft } from '../../lib/requestDraft';
import { formatPhoneBR } from '../../lib/phone';
import { APP_TIME_ZONE, formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { features } from '../../config/features';
import { legalDocById } from '../../config/legal';
import { externalLinkProps } from '../../platform/external';
import { conciergeLink } from '../cliente/concierge';
import {
  DELETE_CONFIRMATION,
  deleteMyAccount,
  exportMyData,
  latestConsents,
  listConsents,
  recordConsent,
  updateProfile,
  withdrawBackgroundCheck,
} from '../../services/account';
import { listMyBlocks, unblockUser } from '../../services/safety';
import type { ConsentPurpose, ConsentRow, ProfileRow } from '../../services/types';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import FieldError from '../../components/FieldError';
import PageStatus from '../../components/PageStatus';
import TermsGate from '../../components/TermsGate';
import ThemeToggle from '../../components/ThemeToggle';
import UiSizeToggle from '../../components/UiSizeToggle';
import RoleAndMore from '../../components/conta/RoleAndMore';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FoldRow from '../../components/ui/FoldRow';
import { simpleScope } from '../../components/ui/simpleScope';
import { cardClassRoomy, cardRowLink, cardSurface, simpleButton, simpleInput, simpleLabel } from '../../components/ui/classes';
import { aceites, bloqueios, conta as t, copiaDosDados, demonstracao, exclusao, meusDados, sairDaConta } from '../../copy/cliente/conta';

const DeviceNotices = lazyPiece(() => import('../../components/avisos/DeviceNotices'));

/** Address that opens the deletion, for whoever comes from /excluir-conta. */
const DELETE_HASH = '#excluir';

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** One subject of the account: a row that opens in place, two taps at most from any right of the person. */
const Row: React.FC<{ title: string; icon: LucideIcon; open?: boolean; children: React.ReactNode }> = ({ title, icon: Icon, open, children }) => (
  <section aria-label={title} className={cardSurface}>
    <FoldRow title={<h2>{title}</h2>} icon={<Icon size={20} aria-hidden="true" className="shrink-0 text-primary" />} open={open}>
      {children}
    </FoldRow>
  </section>
);

/** One of the rows inside "Privacidade e excluir conta". */
const Right: React.FC<{ title: string; open?: boolean; children: React.ReactNode }> = ({ title, open, children }) => (
  <div className="border-t border-gray-100">
    <FoldRow title={<h3>{title}</h3>} open={open}>
      <div className="space-y-4 px-4 pb-4">{children}</div>
    </FoldRow>
  </div>
);

// ---- Profile ---------------------------------------------------------------

const ProfileForm: React.FC<{ profile: ProfileRow; onSaved: () => void }> = ({ profile, onSaved }) => {
  const [fullName, setFullName] = useState(profile.full_name ?? '');
  const [phone, setPhone] = useState(formatPhoneBR(profile.phone));
  const [city, setCity] = useState(profile.city ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await updateProfile(profile.id, { full_name: fullName, phone, city });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <div>
        <label htmlFor="conta-nome" className={simpleLabel}>{meusDados.nome}</label>
        <input id="conta-nome" className={simpleInput} autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="conta-telefone" className={simpleLabel}>{meusDados.telefone}</label>
        <input
          id="conta-telefone"
          className={simpleInput}
          type="tel"
          autoComplete="tel"
          placeholder={meusDados.telefoneExemplo}
          value={phone}
          onChange={e => setPhone(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="conta-cidade" className={simpleLabel}>{meusDados.cidade}</label>
        <input id="conta-cidade" className={simpleInput} autoComplete="address-level2" maxLength={120} value={city} onChange={e => setCity(e.target.value)} />
      </div>
      <ErrorAlert error={error} />
      {saved && <p role="status" className="text-green-700">{meusDados.salvo}</p>}
      <Button type="submit" variant="simple" disabled={busy}>
        {busy ? meusDados.salvando : meusDados.salvar}
      </Button>
    </form>
  );
};

// ---- What the person accepted -----------------------------------------------

const ITEMS: Array<{ purpose: ConsentPurpose; titulo: string; sentido?: string; deNovo?: string; read?: string }> = [
  { purpose: 'terms', ...aceites.itens.terms, read: legalDocById('termos').route },
  { purpose: 'privacy', ...aceites.itens.privacy, read: legalDocById('privacidade').route },
  { purpose: 'age_declaration', ...aceites.itens.age_declaration },
  { purpose: 'background_check', ...aceites.itens.background_check },
  { purpose: 'location', ...aceites.itens.location },
  { purpose: 'ai_assist', ...aceites.itens.ai_assist },
  { purpose: 'marketing', ...aceites.itens.marketing },
];
const TITLES = new Map(ITEMS.map(item => [item.purpose, item.titulo]));

/**
 * Only what has an answer: each permission is asked where it is needed, and a new edition of the terms, at the top
 * of this page (TermsGate). What has a `sentido` is optional and can be taken back here; `deNovo` says what is being
 * allowed when it is given again.
 */
const ConsentsSection: React.FC<{ userId: string }> = ({ userId }) => {
  const history = useAsync(() => listConsents(userId), userId);
  const [busyPurpose, setBusyPurpose] = useState<ConsentPurpose | null>(null);
  const [error, setError] = useState<unknown>(null);

  const decide = async (purpose: ConsentPurpose, granted: boolean) => {
    setBusyPurpose(purpose);
    setError(null);
    try {
      // Withdrawing the background check also marks its files for deletion, in the same call.
      if (purpose === 'background_check' && !granted) await withdrawBackgroundCheck();
      else await recordConsent(userId, purpose, granted);
      history.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusyPurpose(null);
    }
  };

  if (history.loading && !history.data) return <p role="status" className="text-gray-600">{aceites.carregando}</p>;
  if (history.error && !history.data) return <ErrorAlert error={history.error} withAction onRetry={history.reload} />;

  const rows: ConsentRow[] = history.data ?? [];
  if (rows.length === 0) return <p className="text-gray-600">{aceites.vazio}</p>;
  const latest = latestConsents(rows);

  return (
    <>
      <ul className="space-y-4">
        {ITEMS.map(({ purpose, titulo, sentido, deNovo, read }) => {
          const current = latest[purpose];
          if (!current) return null;
          const { granted } = current;
          return (
            <li key={purpose} className="space-y-2">
              <p className="font-semibold text-gray-800">{titulo}</p>
              <p className="text-gray-600">{(granted ? aceites.aceito : aceites.retirado)(formatDateBR(current.at))}</p>
              {read && <Link to={read} className="inline-flex min-h-11 items-center text-primary underline">{aceites.ler}</Link>}
              {sentido && (
                <>
                  <p className="text-gray-600">{granted ? sentido : deNovo}</p>
                  <Button
                    variant="simpleSecondary"
                    disabled={busyPurpose !== null}
                    aria-label={(granted ? aceites.retirarQual : aceites.voltarQual)(titulo)}
                    onClick={() => decide(purpose, !granted)}
                  >
                    {granted ? aceites.retirar : aceites.voltar}
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorAlert error={error} />
      <details>
        <summary className="min-h-11 cursor-pointer py-2 text-primary">{aceites.historico(rows.length)}</summary>
        <ul className="space-y-2 text-gray-700">
          {rows.map(row => (
            <li key={row.id}>{aceites.linha(formatDateTime(row.at), TITLES.get(row.purpose) ?? row.purpose, row.granted, row.version)}</li>
          ))}
        </ul>
      </details>
    </>
  );
};

// ---- Data export and deletion ---------------------------------------------

const ExportSection: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [incomplete, setIncomplete] = useState(false);

  const run = async () => {
    setBusy(true);
    setError(null);
    setDone(false);
    setIncomplete(false);
    try {
      const data = (await exportMyData()) as { unavailable?: unknown[] } | null;
      downloadJson(data, `workeasy-meus-dados-${todayInSaoPaulo()}.json`);
      setIncomplete((data?.unavailable?.length ?? 0) > 0);
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="text-gray-600">{copiaDosDados.texto}</p>
      <ErrorAlert error={error} />
      {done && <p role="status" className="text-green-700">{copiaDosDados.pronto}</p>}
      {incomplete && <p role="alert" className="text-amber-700">{copiaDosDados.incompleto}</p>}
      <Button variant="simpleSecondary" onClick={run} disabled={busy}>
        <Download size={18} aria-hidden="true" /> {busy ? copiaDosDados.baixando : copiaDosDados.baixar}
      </Button>
    </>
  );
};

const DeleteSection: React.FC<{ asked: boolean; onDeleted: () => void }> = ({ asked, onDeleted }) => {
  const [confirmation, setConfirmation] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { careAccess } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (asked) formRef.current?.scrollIntoView?.({ block: 'center' });
  }, [asked]);

  const run = async (event: React.FormEvent) => {
    event.preventDefault();
    // The word is a safety catch, not a typing test: capitals and spaces of the phone's keyboard do not matter
    if (confirmation.trim().toUpperCase() !== DELETE_CONFIRMATION) {
      setMissing(true);
      inputRef.current?.focus();
      return;
    }
    setMissing(false);
    setBusy(true);
    setError(null);
    try {
      await deleteMyAccount(DELETE_CONFIRMATION);
      onDeleted();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={run} noValidate className="space-y-4">
      {[...exclusao.texto, ...(careAccess ? [exclusao.cuidado] : [])].map(line => <p key={line} className="text-gray-600">{line}</p>)}
      <Link to="/excluir-conta" className="inline-flex min-h-11 items-center text-primary underline">{exclusao.tudo}</Link>
      <div>
        <label htmlFor="conta-excluir" className={simpleLabel}>{exclusao.confirmar(DELETE_CONFIRMATION)}</label>
        <input
          ref={inputRef}
          id="conta-excluir"
          className={simpleInput}
          autoComplete="off"
          autoCapitalize="characters"
          value={confirmation}
          onChange={e => setConfirmation(e.target.value)}
          aria-invalid={missing ? true : undefined}
          aria-describedby={missing ? 'conta-excluir-erro' : undefined}
        />
        {missing && <FieldError id="conta-excluir-erro">{exclusao.falta(DELETE_CONFIRMATION)}</FieldError>}
      </div>
      <ErrorAlert error={error} />
      <button
        type="submit"
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={busy}
      >
        <Trash2 size={18} aria-hidden="true" /> {busy ? exclusao.excluindo : t.excluir}
      </button>
    </form>
  );
};

const BlocksSection: React.FC = () => {
  const blocks = useAsync(listMyBlocks, 'blocks');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const remove = async (blockedId: string) => {
    setBusy(blockedId);
    setError(null);
    try {
      await unblockUser(blockedId);
      blocks.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  if (!blocks.error && !error && !blocks.data?.length) return null;

  return (
    <Right title={t.bloqueados}>
      <p className="text-gray-600">{bloqueios.texto}</p>
      <ErrorAlert error={blocks.error ?? error} withAction={!!blocks.error} onRetry={blocks.reload} />
      <ul className="space-y-4">
        {blocks.data?.map(block => {
          const name = block.label ?? (block.origin === 'request' ? bloqueios.cliente : bloqueios.profissional);
          return (
            <li key={block.ref} className="space-y-2">
              <p className="text-gray-800">{name}, {bloqueios.desde(formatDateBR(block.created_at))}</p>
              <Button variant="simpleSecondary" disabled={busy === block.ref} onClick={() => remove(block.ref)} aria-label={bloqueios.desbloquearQuem(name)}>
                {bloqueios.desbloquear}
              </Button>
            </li>
          );
        })}
      </ul>
    </Right>
  );
};

// ---- Page ------------------------------------------------------------------

/** Help on WhatsApp; without a number, the help page. */
const HelpRow: React.FC = () => {
  const phone = features.conciergeWhatsApp;
  const inside = (
    <>
      <CircleHelp size={20} className="shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1 text-base font-semibold text-gray-800">{t.ajuda}</span>
      <ChevronRight size={20} className="text-gray-500" aria-hidden="true" />
    </>
  );
  return phone ? (
    <a {...externalLinkProps(conciergeLink(phone, t.ajudaMensagem))} className={cardRowLink}>{inside}</a>
  ) : (
    <Link to="/sac" className={cardRowLink}>{inside}</Link>
  );
};

const Conta: React.FC = () => {
  useDocumentTitle(pageTitle(t.titulo));
  const auth = useAuth();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [deleted, setDeleted] = useState(false);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [signOutError, setSignOutError] = useState<unknown>(null);
  const [consentsVersion, setConsentsVersion] = useState(0);
  const asked = hash === DELETE_HASH;

  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title={demonstracao.titulo}>
        {demonstracao.linhas.map(line => <p key={line}>{line}</p>)}
      </BackendNotice>
    );
  }

  if (deleted) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div role="status" className={`${cardClassRoomy} space-y-4`}>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-800">
            <CheckCircle2 size={24} className="shrink-0 text-green-600" aria-hidden="true" /> {exclusao.prontoTitulo}
          </h1>
          <p className="text-base text-gray-600">{exclusao.pronto}</p>
          <Link to="/" className={simpleButton}>{exclusao.inicio}</Link>
        </div>
      </div>
    );
  }

  if (auth.loading) return <PageStatus />;
  if (!auth.isAuthenticated || !auth.authUser) {
    // Whoever pressed "Sair" goes to the start, not to the sign-in screen
    return <Navigate to={leaving ? '/' : `/entrar?next=${encodeURIComponent(`/conta${asked ? hash : ''}`)}`} replace />;
  }

  const { authUser, profile } = auth;

  const signOut = async () => {
    setSignOutError(null);
    setLeaving(true);
    try {
      await auth.signOut();
      navigate('/', { replace: true });
    } catch (err) {
      setAsking(false);
      setLeaving(false);
      setSignOutError(err);
    }
  };

  const onDeleted = async () => {
    clearPendingRequestId(authUser.id);
    clearRequestDraft();
    setDeleted(true);
    try {
      await auth.signOut();
    } catch {
      // The user no longer exists on the server; the local session is dropped anyway
    }
  };

  return (
    <div className={`mx-auto w-full max-w-xl space-y-4 px-4 py-6 ${simpleScope}`}>
      <header>
        <h1 className="text-2xl md:text-3xl font-bold text-gray-800">{t.titulo}</h1>
        <p className="break-all text-gray-600">{authUser.email || formatPhoneBR(authUser.phone)}</p>
      </header>
      {/* Whoever came in by the e-mail link (or whose acceptance failed in /entrar) accepts here */}
      <TermsGate userId={authUser.id} onAccepted={() => setConsentsVersion(v => v + 1)} />
      <RoleAndMore />

      <Row title={t.dados} icon={UserRound}>
        <div className="px-4 pb-4">
          {profile ? (
            <ProfileForm key={profile.id} profile={profile} onSaved={auth.refreshProfile} />
          ) : (
            <div className="space-y-3">
              <p className="text-gray-600">{t.semPerfil}</p>
              <Button variant="simpleSecondary" onClick={() => void auth.refreshProfile()}>{t.tentar}</Button>
            </div>
          )}
        </div>
      </Row>
      <div className={cardSurface}>
        <UiSizeToggle className="w-full" />
        <ThemeToggle className="w-full border-t border-gray-100" />
      </div>
      <Suspense fallback={null}>
        <DeviceNotices userId={authUser.id} />
      </Suspense>
      <HelpRow />
      <Row title={t.privacidade} icon={ShieldCheck} open={asked}>
        <Right title={t.aceites}>
          <ConsentsSection key={consentsVersion} userId={authUser.id} />
        </Right>
        <Right title={t.copia}>
          <ExportSection />
        </Right>
        <BlocksSection />
        <Right title={t.excluir} open={asked}>
          <DeleteSection asked={asked} onDeleted={onDeleted} />
        </Right>
      </Row>

      <ErrorAlert error={signOutError} />
      <Button variant="simpleSecondary" onClick={() => setAsking(true)}>
        <LogOut size={18} aria-hidden="true" /> {sairDaConta.botao}
      </Button>
      <ConfirmDialog
        open={asking}
        title={sairDaConta.titulo}
        confirmLabel={sairDaConta.sim}
        cancelLabel={sairDaConta.nao}
        busy={leaving}
        onConfirm={signOut}
        onCancel={() => setAsking(false)}
      >
        {sairDaConta.texto}
      </ConfirmDialog>
    </div>
  );
};

export default Conta;
