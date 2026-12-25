import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, type OtpTarget } from '../../contexts/AuthContext';
import { features } from '../../config/features';
import { entrarSimples as t } from '../../copy/conta/entrarSimples';
import { suggestEmail } from '../../lib/emailHint';
import { errorMessage, toAppError } from '../../lib/errors';
import { trackStep } from '../../lib/journey';
import { clearLoginDraft, readLoginDraft, saveLoginDraft } from '../../lib/loginDraft';
import { safeNext } from '../../lib/navigation';
import { formatPhoneBR } from '../../lib/phone';
import { useStillAt, useWhenHere } from '../../lib/whenHere';
import { externalLinkProps } from '../../platform/external';
import { normalizeTarget } from '../../services/auth';
import ErrorAlert from '../../components/ErrorAlert';
import FieldError from '../../components/FieldError';
import PageStatus from '../../components/PageStatus';
import TermsGate from '../../components/TermsGate';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import LinkButton from '../../components/ui/LinkButton';
import { linkClass, simpleInput } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';
import { ToastContext } from '../../components/ui/toastContext';
import { conciergeLink } from '../cliente/concierge';

type Channel = OtpTarget['kind'];

/** One code a minute to the same address: asked sooner, the sign-in service refuses and the person waits much longer. */
const RESEND_MS = 60_000;

const contactOf = (target: OtpTarget) => (target.kind === 'email' ? target.email : formatPhoneBR(target.phone));

/** What the person was finishing when the sign-in was asked, to say it on the screen. */
const waitingFor = (next: string): keyof typeof t.waiting | null =>
  /^\/pedido(\?|$)/.test(next) ? 'pedido' : /^\/pro\/cadastro(\?|$)/.test(next) ? 'cadastro' : /^\/corridas(\?|$)/.test(next) ? 'corrida' : null;

/** The end of the sign-in: says it worked, unless the screen ahead says it, and goes back to where the person was. */
const GoOn: React.FC<{ to: string; justIn: boolean }> = ({ to, justIn }) => {
  const here = useStillAt(useLocation().key);
  const toast = useContext(ToastContext);
  const say = justIn && !waitingFor(to);
  useEffect(() => {
    if (say) toast?.show(t.signedIn, { tone: 'success' });
  }, [say, toast]);
  // The answer may arrive after the person tapped another screen, which is still loading
  return here ? <Navigate to={to} replace state={{ entrou: justIn }} /> : <PageStatus />;
};

/**
 * The simple sign-in (plan SC-04, DD237), one question per screen: the e-mail, then the code, then the terms and the
 * age, only for whoever has not accepted them. The code step is an entry of its own in the browser history: the
 * phone's "back" corrects the address, and a reload (or a trip to the mail app) comes back to the code.
 */
const EntrarSimples: React.FC = () => {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [draft] = useState(readLoginDraft);
  /** Where the person was going: "Entrar" in the menu opens this same page without it in the address. */
  const [kept] = useState(params.get('next') ?? draft?.next);
  const next = safeNext(params.get('next') ?? kept, '/');
  const methods = features.loginMethods;
  const [channel, setChannel] = useState<Channel>(draft?.target.kind ?? methods[0] ?? 'email');
  const [contact, setContact] = useState(draft ? contactOf(draft.target) : '');
  const [target, setTarget] = useState<OtpTarget | null>(draft?.target ?? null);
  const [sentAt, setSentAt] = useState(draft?.sentAt ?? 0);
  const [now, setNow] = useState(() => Date.now());
  const [code, setCode] = useState('');
  const [suggestion, setSuggestion] = useState<string | null>(null);
  /** What is wrong with the field on the screen, said right below it. */
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [resent, setResent] = useState(false);
  const [struggling, setStruggling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [justIn, setJustIn] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const whenHere = useWhenHere();
  const onCode = target !== null && (location.state as { passo?: string } | null)?.passo === 'codigo';
  const waitLeft = Math.max(0, Math.ceil((sentAt + RESEND_MS - now) / 1000));

  // FD-01: the sign-in journey starts when the screen opens for someone who is not signed in
  const measuring = !auth.isAuthenticated;
  useEffect(() => {
    if (measuring) trackStep('entrar', 'jornada', 'start', { hasAccount: false, uiVersion: 'nova' });
  }, [measuring]);

  // The countdown ticks only while the code step is on screen and there is something left to wait
  useEffect(() => {
    if (!onCode || waitLeft === 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [onCode, waitLeft]);

  useEffect(() => {
    if (onCode) titleRef.current?.scrollIntoView?.({ block: 'center' });
  }, [onCode]);

  if (auth.isAuthenticated && auth.authUser) {
    // Nobody has to accept the terms to delete the account; the account page still asks, in a card of its own
    if (next === '/conta#excluir') return <GoOn to={next} justIn={justIn} />;
    return (
      <div className="mx-auto max-w-md px-4 py-6">
        <TermsGate userId={auth.authUser.id} page>
          <GoOn to={next} justIn={justIn} />
        </TermsGate>
      </div>
    );
  }

  const here = `${location.pathname}${location.search}`;
  const purpose = waitingFor(next);

  const clean = () => {
    setFieldError(null);
    setError(null);
    setSuggestion(null);
    setResent(false);
  };

  const refuse = (message: string) => {
    setFieldError(message);
    fieldRef.current?.focus();
  };

  const deliver = async (to: OtpTarget) => {
    trackStep('entrar', 'codigo_enviado', 'start', { hasAccount: false, uiVersion: 'nova' });
    await auth.signInWithOtp?.(to);
    trackStep('entrar', 'codigo_enviado', 'done', { hasAccount: false, uiVersion: 'nova' });
    const at = Date.now();
    setSentAt(at);
    setNow(at);
    setCode('');
    saveLoginDraft({ target: to, next, sentAt: at });
  };

  const send = async (typed: string, sure = false) => {
    clean();
    if (typed.trim() === '') return refuse(t.missing[channel]);
    const better = channel === 'email' && !sure ? suggestEmail(typed) : null;
    if (better) return setSuggestion(better);
    let to: OtpTarget;
    try {
      to = normalizeTarget(channel === 'email' ? { kind: 'email', email: typed } : { kind: 'phone', phone: typed });
    } catch (err) {
      return refuse(channel === 'email' ? t.incompleteEmail : errorMessage(err));
    }
    setBusy(true);
    try {
      // Back and forth within the wait: the code already sent still serves, so no other one is sent
      if (!target || contactOf(target) !== contactOf(to) || Date.now() - sentAt >= RESEND_MS) await deliver(to);
      setTarget(to);
      setContact(contactOf(to));
      setNow(Date.now());
      whenHere(() => navigate(here, { state: { passo: 'codigo' } }));
    } catch (err) {
      if (['invalid_email', 'invalid_phone'].includes(toAppError(err).code)) refuse(channel === 'email' ? t.incompleteEmail : errorMessage(err));
      else setError(err);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!target) return;
    clean();
    setBusy(true);
    setStruggling(true);
    try {
      await deliver(target);
      setResent(true);
      fieldRef.current?.focus();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (typed: string) => {
    if (!target || busy) return;
    clean();
    if (typed.length !== 6) return refuse(t.shortCode);
    setBusy(true);
    setJustIn(true);
    try {
      trackStep('entrar', 'entrou', 'start', { hasAccount: false, uiVersion: 'nova' });
      await auth.verifyOtp?.(target, typed);
      trackStep('entrar', 'entrou', 'done', { hasAccount: true, uiVersion: 'nova' });
      trackStep('entrar', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
      clearLoginDraft();
    } catch (err) {
      setJustIn(false);
      setStruggling(true);
      if (toAppError(err).code === 'otp_invalid') {
        // An empty field: the next code can be typed or pasted right away
        setCode('');
        refuse(t.wrongCode);
      } else {
        setError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const describedBy = (...ids: Array<string | false | null>) => ids.filter(Boolean).join(' ') || undefined;
  const helpNumber = features.conciergeWhatsApp;

  return (
    <div className={`mx-auto max-w-md px-4 py-6 ${simpleScope}`}>
      {onCode && target ? (
        <form
          key="codigo"
          noValidate
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault();
            void verify(code);
          }}
        >
          <h1 ref={titleRef} className="text-2xl font-bold text-gray-800">
            <label htmlFor="entrar-codigo">{t.codeTitle}</label>
          </h1>
          <p id="entrar-onde" className="text-base text-gray-700">
            {t.whereToLook[target.kind][0]} <strong className="break-words text-gray-800">{contactOf(target)}</strong> {t.whereToLook[target.kind][1]}
          </p>
          <div>
            <input
              id="entrar-codigo"
              ref={fieldRef}
              className={`${simpleInput} text-center font-mono text-lg tracking-[0.4em]`}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              value={code}
              onChange={event => {
                const typed = event.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(typed);
                // The sixth digit, typed or pasted, sends the code without another tap
                if (typed.length === 6) void verify(typed);
              }}
              autoFocus
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={describedBy(fieldError && 'entrar-codigo-erro', 'entrar-onde')}
            />
            {fieldError && <FieldError id="entrar-codigo-erro">{fieldError}</FieldError>}
          </div>
          <ErrorAlert error={error} withAction />
          {resent && <p role="status" className="text-base text-green-800">{t.resent}</p>}
          <Button type="submit" variant="simple" disabled={busy}>
            {busy ? t.verifying : t.verify}
          </Button>
          <div className="text-base text-gray-700">
            <p>{t.notFound[target.kind]}</p>
            {waitLeft > 0 ? (
              <p className="flex min-h-11 items-center">{t.resendIn(waitLeft)}</p>
            ) : (
              <LinkButton className="block" onClick={resend} disabled={busy}>{t.resend}</LinkButton>
            )}
            <LinkButton
              className="block"
              onClick={() => {
                clean();
                setCode('');
                navigate(here, { replace: true, state: null });
              }}
            >
              {t.correct[target.kind]}
            </LinkButton>
            {struggling &&
              (helpNumber ? (
                <a {...externalLinkProps(conciergeLink(helpNumber, t.helpMessage))} className={`${linkClass} inline-flex min-h-11 items-center`}>
                  {t.help}
                </a>
              ) : (
                <Link to="/sac" className={`${linkClass} inline-flex min-h-11 items-center`}>
                  {t.help}
                </Link>
              ))}
          </div>
        </form>
      ) : (
        <form
          key="contato"
          noValidate
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault();
            void send(contact);
          }}
        >
          {purpose && <p className="text-base font-semibold text-primary">{t.waiting[purpose]}</p>}
          <h1 className="text-2xl font-bold text-gray-800">
            <label htmlFor="entrar-contato">{t.ask[channel]}</label>
          </h1>
          <p id="entrar-como" className="text-base text-gray-700">{t.how}</p>
          {/* One way of signing in needs no choice (VITE_LOGIN_METHODS) */}
          {methods.length > 1 && (
            <Chips
              legend={t.channelGroup}
              options={methods.map(value => ({ value, label: t.channels[value] }))}
              value={channel}
              onChange={value => {
                clean();
                setContact('');
                setChannel(value as Channel);
              }}
            />
          )}
          <div>
            <input
              id="entrar-contato"
              ref={fieldRef}
              // Back from the code to correct the e-mail, the field that was tapped before has left the screen
              autoFocus={target !== null}
              className={simpleInput}
              type={channel === 'email' ? 'email' : 'tel'}
              inputMode={channel === 'email' ? 'email' : 'tel'}
              autoComplete={channel === 'email' ? 'email' : 'tel'}
              placeholder={t.example[channel]}
              value={contact}
              onChange={event => {
                setContact(event.target.value);
                clean();
              }}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={describedBy(fieldError && 'entrar-contato-erro', 'entrar-como', channel === 'phone' && 'entrar-sms-nota')}
            />
            {fieldError && <FieldError id="entrar-contato-erro">{fieldError}</FieldError>}
            {channel === 'phone' && <p id="entrar-sms-nota" className="mt-1 text-base text-gray-600">{t.smsNote}</p>}
          </div>
          <ErrorAlert error={error} withAction />
          {suggestion ? (
            <div role="group" aria-labelledby="entrar-sugestao" className="space-y-3">
              <p id="entrar-sugestao" className="text-base text-gray-800">
                {t.didYouMean[0]} <strong className="break-words">{suggestion}</strong>
                {t.didYouMean[1]}
              </p>
              <Button
                variant="simple"
                autoFocus
                onClick={() => {
                  setContact(suggestion);
                  void send(suggestion, true);
                }}
              >
                {t.fix}
              </Button>
              <Button variant="simpleSecondary" onClick={() => void send(contact, true)}>
                {t.keep}
              </Button>
            </div>
          ) : (
            <Button type="submit" variant="simple" disabled={busy}>
              {busy ? t.sending : t.send}
            </Button>
          )}
        </form>
      )}
    </div>
  );
};

export default EntrarSimples;
