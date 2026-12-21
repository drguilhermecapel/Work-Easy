import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, Mail, Smartphone } from 'lucide-react';
import { useAuth, type OtpTarget } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { features } from '../../config/features';
import { safeNext } from '../../lib/navigation';
import { formatPhoneBR, toE164BR } from '../../lib/phone';
import { acceptCurrentTerms } from '../../services/account';
import { normalizeTarget } from '../../services/auth';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import { cardSurface, inputClass } from '../../components/ui/classes';
import { entrar as t } from '../../copy/conta/entrar';
import { trackStep } from '../../lib/journey';

type Channel = OtpTarget['kind'];

const primaryButton =
  'w-full bg-primary text-white font-semibold rounded-xl px-4 py-3 hover:bg-primary-strong disabled:opacity-50 disabled:cursor-not-allowed';

const describeTarget = (target: OtpTarget) => (target.kind === 'email' ? target.email : formatPhoneBR(target.phone));

const Entrar: React.FC = () => {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const methods = features.loginMethods;
  const [channel, setChannel] = useState<Channel>(methods[0] ?? 'email');
  const [contact, setContact] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [declaredAge, setDeclaredAge] = useState(false);
  const [target, setTarget] = useState<OtpTarget | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [resent, setResent] = useState(false);
  /** Signed in, but recording the acceptance of the terms failed: retry before going on. */
  const [consentUserId, setConsentUserId] = useState<string | null>(null);

  // FD-01: the sign-in journey starts when the screen opens for someone who is not signed in
  const measuring = backendEnabled && auth.mode === 'backend' && !auth.isAuthenticated;
  useEffect(() => {
    if (measuring) trackStep('entrar', 'jornada', 'start', { hasAccount: false });
  }, [measuring]);

  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title={t.demoTitle}>
        {t.demoLines.map(line => (
          <p key={line}>{line}</p>
        ))}
      </BackendNotice>
    );
  }

  if (auth.isAuthenticated && !busy && !consentUserId) return <Navigate to={next} replace />;

  const currentTarget = (): OtpTarget =>
    channel === 'email' ? { kind: 'email', email: contact } : { kind: 'phone', phone: contact };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const normalized = normalizeTarget(currentTarget());
      trackStep('entrar', 'codigo_enviado', 'start', { hasAccount: false });
      await auth.signInWithOtp(normalized);
      trackStep('entrar', 'codigo_enviado', 'done', { hasAccount: false });
      setTarget(normalized);
      setCode('');
      setResent(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!target) return;
    setError(null);
    setBusy(true);
    try {
      await auth.signInWithOtp(target);
      setResent(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setError(null);
    setBusy(true);
    let userId: string | null;
    try {
      trackStep('entrar', 'entrou', 'start', { hasAccount: false });
      userId = await auth.verifyOtp(target, code);
      trackStep('entrar', 'entrou', 'done', { hasAccount: true });
      trackStep('entrar', 'jornada', 'done', { hasAccount: true });
    } catch (err) {
      setError(err);
      setBusy(false);
      return;
    }
    // Without a user id the acceptance is asked again by the screens that need it (TermsGate)
    if (userId) await recordTerms(userId);
    else navigate(next, { replace: true });
  };

  /** The boxes were checked before sending the code; the acceptance is recorded once the session exists. */
  const recordTerms = async (userId: string) => {
    setError(null);
    setBusy(true);
    try {
      await acceptCurrentTerms(userId, { ageDeclared: declaredAge });
      setConsentUserId(null);
      navigate(next, { replace: true });
    } catch (err) {
      setConsentUserId(userId);
      setError(err);
      setBusy(false);
    }
  };

  const signOutInstead = async () => {
    setError(null);
    try {
      await auth.signOut();
      setConsentUserId(null);
      setTarget(null);
      setCode('');
    } catch (err) {
      setError(err);
    }
  };

  const phoneHint = channel === 'phone' && contact.length > 0 && !toE164BR(contact);

  return (
    <div className="max-w-md mx-auto px-4 py-10">
      <div className={`${cardSurface} p-6`}>
        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
          <KeyRound size={22} className="text-primary" aria-hidden="true" /> {t.title}
        </h1>

        {consentUserId ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-gray-700">{t.consentFailed}</p>
            <ErrorAlert error={error} withAction />
            <button type="button" className={primaryButton} disabled={busy} onClick={() => recordTerms(consentUserId)}>
              {busy ? t.consentRetrying : t.consentRetry}
            </button>
            <button type="button" className="w-full text-sm text-gray-500 hover:underline" onClick={signOutInstead} disabled={busy}>
              {t.signOut}
            </button>
          </div>
        ) : !target ? (
          <form onSubmit={send} className="mt-4 space-y-4" noValidate>
            <p className="text-sm text-gray-600">{t.intro}</p>

            {/* One way of signing in needs no choice (VITE_LOGIN_METHODS) */}
            {methods.length > 1 && <div role="group" aria-label={t.channelGroup} className="grid grid-cols-2 gap-2 bg-gray-100 rounded-xl p-1">
              {(
                [
                  ['email', t.channels.email, Mail],
                  ['phone', t.channels.phone, Smartphone],
                ] as const
              ).filter(([value]) => methods.includes(value)).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={channel === value}
                  onClick={() => {
                    setChannel(value);
                    setContact('');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium ${
                    channel === value ? 'bg-white shadow-sm text-primary' : 'text-gray-600'
                  }`}
                >
                  <Icon size={16} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>}

            <div>
              <label htmlFor="entrar-contato" className="block text-sm font-medium text-gray-700 mb-1">
                {t.contactLabel[channel]}
              </label>
              <input
                id="entrar-contato"
                className={inputClass}
                type={channel === 'email' ? 'email' : 'tel'}
                inputMode={channel === 'email' ? 'email' : 'tel'}
                autoComplete={channel === 'email' ? 'email' : 'tel'}
                placeholder={t.contactPlaceholder[channel]}
                value={contact}
                onChange={e => setContact(e.target.value)}
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={[channel === 'phone' ? 'entrar-sms-nota' : '', error ? 'entrar-erro' : ''].filter(Boolean).join(' ') || undefined}
              />
              {channel === 'phone' && (
                <p id="entrar-sms-nota" className="text-xs text-gray-500 mt-1">
                  {phoneHint ? `${t.phoneHint} ` : ''}
                  {t.smsNote}
                </p>
              )}
            </div>

            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                className="mt-1"
                checked={acceptedTerms}
                onChange={e => setAcceptedTerms(e.target.checked)}
              />
              <span>
                {t.termsBefore}{' '}
                <Link to="/termos" className="text-primary underline">
                  {t.termsLink}
                </Link>{' '}
                {t.termsMiddle}{' '}
                <Link to="/privacidade" className="text-primary underline">
                  {t.privacyLink}
                </Link>
                {t.termsAfter}
              </span>
            </label>

            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" checked={declaredAge} onChange={e => setDeclaredAge(e.target.checked)} />
              <span>{t.age}</span>
            </label>

            <ErrorAlert id="entrar-erro" error={error} withAction />

            <button
              type="submit"
              className={primaryButton}
              disabled={busy || !acceptedTerms || !declaredAge || contact.trim() === ''}
            >
              {busy ? t.sending : t.send}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="mt-4 space-y-4" noValidate>
            <p className="text-sm text-gray-600" aria-live="polite">
              {t.sentBefore} <strong className="text-gray-800 break-all">{describeTarget(target)}</strong>
              {t.sentAfter}
              {target.kind === 'email' && ` ${t.spamHint}`}
            </p>
            <div>
              <label htmlFor="entrar-codigo" className="block text-sm font-medium text-gray-700 mb-1">
                {t.codeLabel}
              </label>
              <input
                id="entrar-codigo"
                className={`${inputClass} tracking-[0.4em] text-center font-mono text-lg`}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                autoFocus
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'entrar-codigo-erro' : undefined}
              />
            </div>

            <ErrorAlert id="entrar-codigo-erro" error={error} withAction />
            {resent && !error && (
              <p role="status" className="text-sm text-green-700">
                {t.resent}
              </p>
            )}

            <button type="submit" className={primaryButton} disabled={busy || code.length !== 6}>
              {busy ? t.verifying : t.verify}
            </button>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <button type="button" className="text-primary hover:underline disabled:opacity-50" onClick={resend} disabled={busy}>
                {t.resend}
              </button>
              <button
                type="button"
                className="text-gray-500 hover:underline"
                onClick={() => {
                  setTarget(null);
                  setCode('');
                  setError(null);
                }}
              >
                {t.otherContact[target.kind]}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default Entrar;
