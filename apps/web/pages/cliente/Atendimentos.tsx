import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { roleModeFor } from '../../lib/roleMode';
import BackendNotice from '../../components/BackendNotice';
import PageStatus from '../../components/PageStatus';

/** The address of the list of both sides from before. Each side has its own: "Meus serviços", or the agenda of who works (DD237). */
const Atendimentos: React.FC = () => {
  const auth = useAuth();
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title="Atendimentos online ainda não disponíveis">
        <p>Nesta versão de demonstração, os atendimentos não ficam guardados no app.</p>
        <p>
          O painel de demonstração continua em <Link to="/dashboard" className="text-primary underline">Meus Pedidos</Link>, com
          dados fictícios.
        </p>
      </BackendNotice>
    );
  }
  // Which side it is depends on the registration, read with the session
  if (auth.loading) return <PageStatus />;
  return <Navigate to={roleModeFor(!!auth.provider) === 'profissional' ? '/pro/agenda' : '/meus-servicos'} replace />;
};

export default Atendimentos;
