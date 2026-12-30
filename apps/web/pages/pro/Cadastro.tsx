import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import PageStatus from '../../components/PageStatus';
import ProPage from '../../components/pro/ProPage';
import { usePro } from '../../components/pro/proContext';
import { WORKER_DRAFT, partOf, type RegistrationPart } from '../../components/pro/cadastro/registration';
import FocusedStatus from '../../components/ui/FocusedStatus';
import { useAuth } from '../../contexts/AuthContext';
import { meuCadastro } from '../../copy/trabalho/meuCadastro';
import { trackStep } from '../../lib/journey';
import { captureSignupSourceOfLink } from '../../lib/signupSource';
import { backendEnabled } from '../../lib/supabase';
import { clearDraft, readDraft } from '../../lib/useDraft';

// Plan QT-02: the questions that make the registration
const CadastroRapido = lazy(() => import('./CadastroRapido'));
// Plan QT-04: the documents one by one, with the camera
const CadastroDocumentos = lazy(() => import('./CadastroDocumentos'));
// What was already told, one part per screen
const CadastroPartes = lazy(() => import('./CadastroPartes'));

const Content: React.FC<{ justCreated: boolean; part: RegistrationPart | null }> = ({ justCreated, part }) => {
  const { provider } = usePro();
  // FD-01: the sign-up journey starts when the screen opens for someone whose registration is a draft (CadastroRapido counts who has none)
  const measuring = provider?.status === 'draft';
  useEffect(() => {
    if (measuring) trackStep('cadastro', 'jornada', 'start', { hasAccount: true });
  }, [measuring]);
  // The questions were answered again, signed out, and the account that signed in was already registered: the
  // answers are not used, and saying nothing would look like they were
  const [answeredAgain] = useState(() => Boolean(provider) && !justCreated && readDraft<{ signingIn?: boolean }>(WORKER_DRAFT)?.signingIn === true);
  useEffect(() => {
    if (answeredAgain) [WORKER_DRAFT, `${WORKER_DRAFT}:onde`, `${WORKER_DRAFT}:passo`].forEach(clearDraft);
  }, [answeredAgain]);
  if (!provider) return null;
  return (
    <Suspense fallback={<PageStatus />}>
      {answeredAgain && <FocusedStatus className="mb-5">{meuCadastro.jaTinha}</FocusedStatus>}
      {part ? <CadastroPartes part={part} /> : <CadastroDocumentos justCreated={justCreated} />}
    </Suspense>
  );
};

const Cadastro: React.FC = () => {
  const auth = useAuth();
  // "Criar meu cadastro" works before the app loads, and then ?origem= of the QR card stayed behind (plan LO-07)
  useEffect(() => {
    captureSignupSourceOfLink(document.referrer, window.location.origin);
  }, []);
  const [justCreated, setJustCreated] = useState(false);
  const [params] = useSearchParams();
  const part = partOf(params.get('parte'));
  const page = useRef<HTMLDivElement>(null);
  const shown = useRef(part);
  useEffect(() => {
    if (shown.current === part) return;
    shown.current = part;
    // Only the search of the address changed, which the app does not take for a new page (AccessibilityLayer)
    document.documentElement.scrollTop = 0;
    // A part puts the focus on its own title (CadastroPartes)
    const title = part ? null : page.current?.querySelector('h1');
    title?.setAttribute('tabindex', '-1');
    title?.focus({ preventScroll: true });
  }, [part]);
  // The questions that made the registration are over, and each one is an entry of the history that would show the
  // documents once more: the phone's Back goes past them. The entry this page opened at stays: it may be a reload
  const { key, state } = useLocation();
  const navigate = useNavigate();
  const back = useNavigationType() === 'POP';
  const [opened] = useState(key);
  const question = (state as { passo?: string } | null)?.passo;
  const over = Boolean(auth.provider) && !part && back && key !== opened && question !== undefined;
  useEffect(() => {
    if (over && (window.history.state as { idx?: number } | null)?.idx) navigate(-1);
  }, [over, key, navigate]);
  // A visitor answers the questions before signing in, so it stands outside ProPage, which asks for a session
  if (backendEnabled && auth.mode === 'backend') {
    if (auth.loading && !auth.provider) return <PageStatus />;
    // When the registration could not be read, ProPage says so; who has just created it reads here that it exists
    if (!auth.provider && (justCreated || !auth.providerError)) {
      return (
        <Suspense fallback={<PageStatus />}>
          <CadastroRapido onCreated={() => setJustCreated(true)} />
        </Suspense>
      );
    }
  }
  return (
    <div ref={page}>
      <ProPage title={meuCadastro.titulo} needsProvider={false}>
        <Content justCreated={justCreated} part={part} />
      </ProPage>
    </div>
  );
};

export default Cadastro;
