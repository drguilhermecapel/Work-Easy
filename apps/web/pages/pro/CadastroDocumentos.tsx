import React, { Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import DocumentStep from '../../components/pro/cadastro/DocumentStep';
import RegistrationHelp from '../../components/pro/cadastro/RegistrationHelp';
import RegistrationList from '../../components/pro/cadastro/RegistrationList';
import { documentWords } from '../../components/pro/cadastro/documentWords';
import { partHref, readPlan } from '../../components/pro/cadastro/registration';
import { documentQueue, type DocumentTarget } from '../../components/pro/documentQueue';
import { useProvider } from '../../components/pro/proContext';
import ReviewForecast from '../../components/pro/ReviewForecast';
import Button from '../../components/ui/Button';
import FoldRow from '../../components/ui/FoldRow';
import { cardClassRoomy, cardSurface, simpleButton, simpleSecondaryButton } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';
import { documentos as t } from '../../copy/trabalho/documentos';
import { meuCadastro } from '../../copy/trabalho/meuCadastro';
import { AppError } from '../../lib/errors';
import { trackStep } from '../../lib/journey';
import { lazyPiece } from '../../lib/lazyPiece';
import { useAsync } from '../../lib/useAsync';
import { latestConsents, listConsents } from '../../services/account';
import { getPlaceName } from '../../services/neighborhoods';
import { listMyOccupations, submitForReview, uploadProviderDocument } from '../../services/providers';
import { getVerificationPlan, type VerificationPlan } from '../../services/verificationPlan';

// Plan QT-04: after the questions, one document per screen, taken with the camera. The last
// one needed sends the registration by itself, and the same address then says where it stands, asks for what is
// missing, and lists what the person may change (each part on its own screen, CadastroPartes).

const PushOptIn = lazyPiece(() => import('../../components/avisos/PushOptIn'));

const title = 'text-lg font-bold text-gray-800 focus:outline-hidden';
const foldLink = 'inline-flex min-h-11 items-center text-primary underline';

const Frame: React.FC<{ children: ReactNode }> = ({ children }) => <div className={`mx-auto max-w-xl space-y-5 ${simpleScope}`}>{children}</div>;

const CadastroDocumentos: React.FC<{ justCreated: boolean }> = ({ justCreated }) => {
  const { provider, refresh, userId } = useProvider();
  // The database said it is no longer a draft: the screen moves on without waiting for the account to be read again
  const [submitted, setSubmitted] = useState(false);
  const status = submitted && provider.status === 'draft' ? 'pending_review' : provider.status;
  const data = useAsync(async () => {
    const [plan, consents, occupations, place] = await Promise.all([
      readPlan(provider.id),
      listConsents(userId),
      listMyOccupations(provider.id),
      // Only to show it back: without the answer the row says nothing
      provider.base_neighborhood_id ? getPlaceName(provider.base_neighborhood_id).then(name => name ?? undefined, () => undefined) : null,
    ]);
    return {
      plan,
      consent: latestConsents(consents).background_check?.granted,
      registryRejected: occupations.some(item => item.registry_status === 'rejected'),
      someApproved: occupations.some(item => item.approved),
      place,
      work: occupations.map(item => findOccupation(item.occupation_slug)?.name ?? item.occupation_slug).join(', '),
    };
  }, `${provider.id}:${status}:${provider.base_neighborhood_id ?? ''}`);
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
  // What only another screen solves
  const pending = [
    ...(data.data?.registryRejected ? [{ title: t.registroTitulo, text: t.registroRecusado, action: t.corrigirRegistro, to: partHref('registro') }] : []),
    ...(data.data && !provider.base_neighborhood_id ? [{ title: t.bairrosTitulo, text: t.semBairro, action: t.escolherBairros, to: partHref('bairros') }] : []),
  ];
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
      trackStep('cadastro', 'enviado', 'start', { hasAccount: true });
      await submitForReview();
      trackStep('cadastro', 'enviado', 'done', { hasAccount: true });
      trackStep('cadastro', 'jornada', 'done', { hasAccount: true });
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
    // Without a neighborhood no request arrives, for one: the person sees what is pending before sending
    if (status === 'draft' && pending.length === 0 && documentQueue(next, status).targets.length === 0) await submit();
  };

  const accept = async (item: DocumentTarget, file: File) => {
    await uploadProviderDocument({ step: item.step, file, part: item.part });
    setSentHere(true);
    if (item.step === 'antecedentes') setConsentHere(true);
    await advance();
  };

  if (status === 'suspended') {
    return (
      <Frame>
        <section aria-labelledby="cad-situacao" className={`${cardClassRoomy} space-y-3`}>
          <h2 id="cad-situacao" className={title}>{meuCadastro.suspensoTitulo}</h2>
          <p className="text-base text-gray-700">{meuCadastro.suspensoTexto}</p>
          <RegistrationHelp main />
        </section>
      </Frame>
    );
  }
  if (lost) {
    return (
      <Frame>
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
        </section>
        <RegistrationHelp />
      </Frame>
    );
  }
  if (!plan || !queue || !data.data) {
    if (!data.error) return <PageStatus />;
    return (
      <Frame>
        <ErrorAlert error={data.error} withAction onRetry={data.reload} />
        {status !== 'draft' && <RegistrationList />}
        <RegistrationHelp />
      </Frame>
    );
  }

  // One blue button on the screen: the file to send or, without one, the first thing pending
  const notes = pending.map((item, index) => (
    <section key={item.to} aria-labelledby={`cad-falta-${index}`} className={`${cardClassRoomy} space-y-3`}>
      <h2 id={`cad-falta-${index}`} className={title}>{item.title}</h2>
      <p className="text-base text-gray-700">{item.text}</p>
      <Link to={item.to} className={target || index > 0 ? simpleSecondaryButton : simpleButton}>{item.action}</Link>
    </section>
  ));
  const step = target && (
    <DocumentStep key={target.id} item={target} plan={plan} userId={userId} consented={consent === true} onAccept={file => accept(target, file)} />
  );
  const stepTitle = target && documentWords(plan, target).title;

  if (status === 'draft') {
    // One thing at a time: the files, then what is pending, and only then the button that sends
    const waits = !step && notes.length > 0;
    return (
      <Frame>
        {waits && notes}
        <section aria-labelledby="cad-doc" className={`${cardClassRoomy} space-y-4`}>
          {justCreated && queue.targets.length === queue.total && <p className="text-base text-green-800">{t.criado}</p>}
          <div>
            {step && queue.total > 1 && <p className="text-base text-gray-600">{t.passo(queue.total - queue.targets.length + 1, queue.total)}</p>}
            <h2 id="cad-doc" ref={heading} tabIndex={-1} className={title}>{stepTitle ?? (waits ? t.depoisEnvie : t.tudoPronto)}</h2>
          </div>
          {step ?? (
            <>
              {!waits && <p className="text-base text-gray-700">{t.tudoProntoTexto}</p>}
              <ErrorAlert error={error} />
              <Button variant={waits ? 'simpleSecondary' : 'simple'} disabled={submitting} onClick={() => void submit()}>
                {submitting ? t.enviando : t.enviar}
              </Button>
            </>
          )}
        </section>
        {/* Out of the way of the file that is being asked for: only who made a mistake opens it */}
        <div className={cardSurface}>
          <FoldRow title={meuCadastro.mudar}>
            <div className="flex flex-col items-start px-4 pb-3 text-base">
              {data.data.work && <p className="mb-2 text-gray-700">{meuCadastro.oQueFaz(data.data.work)}</p>}
              <Link to={partHref('servicos')} className={foldLink}>{meuCadastro.partes.servicos}</Link>
              <Link to={partHref('nome')} className={foldLink}>{meuCadastro.partes.nome}</Link>
              <Link to={partHref('bairros')} className={foldLink}>{meuCadastro.partes.bairros}</Link>
              {/* Only a draft can take a file back, and the consent of the certificate says so */}
              {queue.targets.length < queue.total && <Link to={partHref('documentos')} className={foldLink}>{t.verEnviados}</Link>}
            </div>
          </FoldRow>
        </div>
        <RegistrationHelp />
      </Frame>
    );
  }

  // Where the registration stands. With a file still to send, it says so instead of telling the person to wait
  let head: string = status === 'pending_review' ? t.enviadoTitulo : t.aprovadoTitulo;
  let text: string | null = null;
  if (step) text = t.faltaAbaixo;
  else if (status === 'pending_review') text = t.enviadoTexto;
  else if (sentHere) {
    head = t.recebidoTitulo;
    text = t.recebidoTexto;
  } else if (!notes.length) {
    if (!provider.accepts_platform_requests) text = meuCadastro.semPedidos;
    else text = data.data.someApproved ? meuCadastro.aprovadoTexto : meuCadastro.faltaProfissao;
  }
  return (
    <Frame>
      <section aria-labelledby="cad-situacao" className={`${cardClassRoomy} space-y-2`}>
        <h2 id="cad-situacao" ref={heading} tabIndex={-1} className={`flex items-center gap-2 ${title}`}>
          <CheckCircle2 size={22} className="shrink-0 text-green-700" aria-hidden="true" /> {head}
        </h2>
        {text && <p className="text-base text-gray-700">{text}</p>}
        <ReviewForecast providerId={provider.id} status={status} version={place} className="text-base font-semibold text-gray-800" />
        {!step && notes.length === 0 && (status === 'pending_review' || sentHere) && <p className="text-base text-gray-700">{t.nadaAgora}</p>}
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
            <h2 id="cad-proximo" className={title}>{stepTitle}</h2>
          </div>
          {step}
        </section>
      )}
      {notes}
      <RegistrationList place={data.data.place} allSent={queue.targets.length === 0} work={data.data.work} />
      <RegistrationHelp />
    </Frame>
  );
};

export default CadastroDocumentos;
