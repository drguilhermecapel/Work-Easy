import React from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import BackendNotice from '../../components/BackendNotice';
import RequireSession from '../../components/RequireSession';
// Not loaded apart: it would start to read the data one round trip later
import PedidoAoVivo from './PedidoAoVivo';

const PedidoDetalhe: React.FC = () => {
  const auth = useAuth();
  const { id = '' } = useParams();
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title="Pedidos online ainda não disponíveis">
        <p>Nesta versão de demonstração, os pedidos não ficam guardados no app.</p>
      </BackendNotice>
    );
  }
  return (
    <RequireSession>
      <PedidoAoVivo key={id} id={id} />
    </RequireSession>
  );
};

export default PedidoDetalhe;
