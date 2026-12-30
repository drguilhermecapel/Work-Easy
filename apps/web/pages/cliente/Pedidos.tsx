import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import BackendNotice from '../../components/BackendNotice';

/** The address of the list from before (links of e-mails and notices): "Meus serviços" shows requests and services together (plan SC-01). */
const Pedidos: React.FC = () => {
  const auth = useAuth();
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title="Pedidos online ainda não disponíveis">
        <p>Nesta versão de demonstração, os pedidos não ficam guardados no app.</p>
        <p>
          O painel de demonstração continua em <Link to="/dashboard" className="text-primary underline">Meus Pedidos</Link>, com
          dados fictícios.
        </p>
      </BackendNotice>
    );
  }
  return <Navigate to="/meus-servicos" replace />;
};

export default Pedidos;
