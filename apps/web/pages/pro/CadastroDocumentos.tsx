import React, { Suspense, lazy, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { VERIFICATION_LABELS } from '../../catalog/labels';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import BackgroundCheckGuide from '../../components/pro/BackgroundCheckGuide';
import DocumentCapture from '../../components/pro/DocumentCapture';
import { documentQueue, type DocumentTarget } from '../../components/pro/documentQueue';
import { useProvider } from '../../components/pro/proContext';
import ReviewForecast from '../../components/pro/ReviewForecast';
import Button from '../../components/ui/Button';
import { cardClassRoomy } from '../../components/ui/classes';
import { features } from '../../config/features';
import { documentos as t } from '../../copy/trabalho/documentos';
import { AppError } from '../../lib/errors';
import { trackStep } from '../../lib/journey';
import { useAsync } from '../../lib/useAsync';
import { externalLinkProps } from '../../platform/external';
import { latestConsents, listConsents } from '../../services/account';
import { listMyNeighborhoodIds, listMyOccupations, submitForReview, uploadProviderDocument } from '../../services/providers';
import { getVerificationPlan, type VerificationPlan } from '../../services/verificationPlan';
import { conciergeLink } from '../cliente/concierge';

// Plan QT-04 (ui_journeys.trabalho): after the four answers, one document per screen, taken with the camera. The last
// one needed sends the registration by itself, and the same address then shows where it stands and the next step.

const PushOptIn = lazy(() => import('../../components/avisos/PushOptIn'));

const ALL = '/pro/cadastro?ver=tudo';

const readPlan = async (providerId: string): Promise<VerificationPlan> => {
  const plan = await getVerificationPlan(providerId);
  if (!plan) throw new AppError('server_error');
  return plan;
};

const Help: React.FC = () => {
  const phone = features.conciergeWhatsApp;
  const look = 'inline-flex min-h-11 items-center gap-2 text-base text-primary underline';
  return phone ? (
    <a {...externalLinkProps(conciergeLink(phone, t.pessoaMensagem))} className={look}>
      <MessageCircle size={18} aria-hidden="true" /> {t.pessoa}
    </a>
  ) : (
    <Link to="/sac" className={look}>{t.pessoa}</Link>
  );
};

const CadastroDocumentos: React.FC<{
  justCreated: boolean;
  /** What an approved provider with nothing left to send sees: the whole registration. */
  complete: ReactNode;
}> = ({ justCreated, complete }) => {
  const { provider, refresh, userId } = useProvider();
  // The database said it is no longer a draft: the screen moves on without waiting for the account to be read again
  const [submitted, setSubmitted] = useState(false);
  const status = submitted && provider.status === 'draft' ? 'pending_review' : provider.status;
  const data = useAsync(async () => {
    const [plan, consents, occupations, neighborhoods] = await Promise.all([
      readPlan(provider.id),
      listConsents(userId),
      listMyOccupations(provider.id),
      listMyNeighborhoodIds(provider.id),
    ]);
    return {
      plan,
      consent: latestConsents(consents).background_check?.granted,
      registryRejected: occupations.some(item => item.registry_status === 'rejected'),
      noNeighborhood: neighborhoods.length === 0,
    };
  }, `${provider.id}:${status}`);
  // What an upload on this screen left, ahead of what was read when it opened
  const [fresh, setFresh] = useState<{ status: string; plan: VerificationPlan } | null>(null);
  // Sending the certificate records the consent, whatever was read before
  const [consentHere, setConsentHere] = useState(false);
  const [sentHere, setSentHere] = useState(false);
  // The file arrived but the plan could not be read again: asking for it once more would be wrong
  const [lost, setLost] = useState<'waiting' | 'reading' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const consent = consentHere || data.data?.consent;
  const plan = fresh?.status === status ? fresh.plan : data.data?.plan;
  const queue = plan ? documentQueue(plan, status, consent === false) : null;
  const target = queue?.targets[0];

  // The step that had the focus is gone: the next heading takes it, but not on a plain visit.
  // Before the paint, so nobody sees (or hears) the new step while the focus is still lost
  const moves = justCreated || sentHere || submitted;
  const place = `${status}:${lost ? 'chegou' : target?.id ?? (queue ? 'fim' : '')}`;
  useLayoutEffect(() => {
    if (moves) heading.current?.focus();
  }, [moves, place]);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      trackStep('cadastro', 'enviado', 'start', { hasAccount: true, uiVersion: 'nova' });
      await submitForReview();
      trackStep('cadastro', 'enviado', 'done', { hasAccount: true, uiVersion: 'nova' });
      trackStep('cadastro', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
      setSubmitted(true);
      refresh();
    } catch (err) {
      // An earlier answer was lost on the way: it had been sent
      if (err instanceof AppError && err.code === 'invalid_transition') {
        setSubmitted(true);
        refresh();
      } else setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  /** Reads the plan after an upload and, when nothing else is needed, sends the registration. */
  const advance = async () => {
    const next = await getVerificationPlan(provider.id);
    if (!next) {
      setLost('waiting');
      return;
    }
    setLost(null);
    setFresh({ status, plan: next });
    // Without a neighborhood no request arrives: the person sees that before sending
    if (status === 'draft' && !data.data?.noNeighborhood && documentQueue(next, status).targets.length === 0) await submit();
  };

  const accept = async (item: DocumentTarget, file: File) => {
    await uploadProviderDocument({ step: item.step, file, part: item.part });
    setSentHere(true);
    if (item.step === 'antecedentes') setConsentHere(true);
    await advance();
  };

  const title = 'text-lg font-bold text-gray-800';
  const frame = (body: ReactNode) => (
    <div className="mx-auto max-w-xl space-y-5">
      {body}
      <div className="flex flex-wrap gap-x-6">
        <Link to={ALL} className="inline-flex min-h-11 items-center text-base text-primary underline">{t.verTudo}</Link>
        <Help />
      </div>
    </div>
  );

  if (lost) {
    return frame(
      <section aria-labelledby="cad-chegou" className={`${cardClassRoomy} space-y-4`}>
        <h2 id="cad-chegou" ref={heading} tabIndex={-1} className={title}>{t.chegou}</h2>
        <p role="alert" className="text-base text-gray-700">{t.chegouTexto}</p>
        <Button
          variant="simple"
          disabled={lost === 'reading'}
          onClick={() => {
            setLost('reading');
            void advance();
          }}
        >
          {lost === 'reading' ? t.carregando : t.continuar}
        </Button>
      </section>,
    );
  }
  if (!queue) {
    if (!data.error) return <PageStatus />;
    return status === 'approved' ? <>{complete}</> : frame(<ErrorAlert error={data.error} withAction onRetry={data.reload} />);
  }
  if (status === 'approved' && !target && !sentHere) return <>{complete}</>;

  const pending = [data.data?.registryRejected && t.registroRecusado, data.data?.noNeighborhood && t.semBairro].filter(Boolean);
  const notes = pending.length > 0 && (
    <section className={`${cardClassRoomy} space-y-2`}>
      {pending.map(text => <p key={String(text)} className="text-base text-gray-800">{text}</p>)}
      <Link to={ALL} className="inline-flex min-h-11 items-center text-base font-semibold text-primary underline">{t.corrigir}</Link>
    </section>
  );

  const capture = (item: DocumentTarget) => {
    const texts = item.part ? t.partes[item.part] : null;
    const isGuide = item.step === 'antecedentes';
    return {
      title: texts?.titulo ?? (isGuide ? t.antecedentes.titulo : VERIFICATION_LABELS[item.step]),
      body: (
        <>
          {item.withdrawn && <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{t.antecedentes.retirada}</p>}
          {item.rejected && !item.withdrawn && (
            <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{item.reason ? t.recusado(item.reason) : t.recusadoSemMotivo}</p>
          )}
          {isGuide ? (
            <BackgroundCheckGuide key={item.id} userId={userId} consented={consent === true} onAccept={file => accept(item, file)} />
          ) : (
            <>
              <p className="text-base text-gray-700">{texts?.dica ?? t.outroDica}</p>
              <DocumentCapture
                key={item.id}
                id={item.id}
                facing={item.part === 'selfie' ? 'user' : 'environment'}
                photoOnly={item.part === 'selfie'}
                onAccept={file => accept(item, file)}
              />
            </>
          )}
        </>
      ),
    };
  };

  let body: ReactNode;
  if (status === 'draft') {
    const step = target ? capture(target) : null;
    body = (
      <section aria-labelledby="cad-doc" className={`${cardClassRoomy} space-y-4`}>
        {justCreated && !sentHere && <p className="text-base text-green-800">{t.criado}</p>}
        <div>
          {step && queue.total > 1 && <p className="text-base text-gray-600">{t.passo(queue.total - queue.targets.length + 1, queue.total)}</p>}
          <h2 id="cad-doc" ref={heading} tabIndex={-1} className={title}>{step ? step.title : t.tudoPronto}</h2>
        </div>
        {step?.body ?? (
          <>
            <p className="text-base text-gray-700">{t.tudoProntoTexto}</p>
            <ErrorAlert error={error} />
            <Button variant="simple" disabled={submitting} onClick={() => void submit()}>{submitting ? t.enviando : t.enviar}</Button>
          </>
        )}
      </section>
    );
  } else {
    const step = target ? capture(target) : null;
    const [head, text] =
      status === 'pending_review'
        ? [t.enviadoTitulo, t.enviadoTexto]
        : step
          ? [t.aprovadoTitulo, t.aprovadoTexto]
          : [t.recebidoTitulo, t.recebidoTexto];
    body = (
      <>
        <section aria-labelledby="cad-situacao" className={`${cardClassRoomy} space-y-2`}>
          <h2 id="cad-situacao" ref={heading} tabIndex={-1} className={`flex items-center gap-2 ${title}`}>
            <CheckCircle2 size={22} className="shrink-0 text-green-700" aria-hidden="true" /> {head}
          </h2>
          <p className="text-base text-gray-700">{text}</p>
          <ReviewForecast providerId={provider.id} status={status} version={place} className="text-base font-semibold text-gray-800" />
          {!step && !notes && <p className="text-base text-gray-700">{t.nadaAgora}</p>}
        </section>
        {status === 'pending_review' && (
          <Suspense fallback={null}>
            <PushOptIn userId={provider.id} moment="cadastro" />
          </Suspense>
        )}
        {step && (
          <section aria-labelledby="cad-proximo" className={`${cardClassRoomy} space-y-4`}>
            <div>
              <p className="text-base text-gray-600">{t.proximo}</p>
              <h2 id="cad-proximo" className={title}>{step.title}</h2>
            </div>
            {step.body}
          </section>
        )}
      </>
    );
  }
  return frame(
    <>
      {body}
      {notes}
    </>,
  );
};

export default CadastroDocumentos;
