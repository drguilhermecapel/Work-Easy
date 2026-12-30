import React from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { entrar as t } from '../../copy/conta/entrar';
import BackendNotice from '../../components/BackendNotice';
import EntrarSimples from './EntrarSimples';

/** /entrar: one question per screen (DD237). */
const Entrar: React.FC = () => {
  useDocumentTitle(pageTitle(t.title));
  const auth = useAuth();
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title={t.demoTitle}>
        {t.demoLines.map(line => (
          <p key={line}>{line}</p>
        ))}
      </BackendNotice>
    );
  }
  return <EntrarSimples />;
};

export default Entrar;
