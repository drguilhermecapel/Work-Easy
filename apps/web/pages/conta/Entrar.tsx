import React, { Suspense, lazy } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { useJourney } from '../../lib/useJourney';
import { entrar as t } from '../../copy/conta/entrar';
import BackendNotice from '../../components/BackendNotice';
import Loading from '../../components/ui/Loading';
import EntrarSimples from './EntrarSimples';

// The way back while ui_journeys.cliente can still be turned off (plan rule 5): leaves with the old screens
const EntrarAntiga = lazy(() => import('./EntrarAntiga'));

/** /entrar: one question per screen (DD237), or the old form where the old screens are on. */
const Entrar: React.FC = () => {
  useDocumentTitle(pageTitle(t.title));
  const auth = useAuth();
  const { isNew } = useJourney('cliente');
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title={t.demoTitle}>
        {t.demoLines.map(line => (
          <p key={line}>{line}</p>
        ))}
      </BackendNotice>
    );
  }
  return isNew ? <EntrarSimples /> : <Suspense fallback={<Loading />}><EntrarAntiga /></Suspense>;
};

export default Entrar;
