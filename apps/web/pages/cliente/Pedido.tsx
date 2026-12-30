import React, { Suspense, lazy } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { RIDE_DRIVERS } from '../../catalog/rideDrivers.mjs';
import Loading from '../../components/ui/Loading';
import { useAuth } from '../../contexts/AuthContext';
import { pedido } from '../../copy/cliente/pedido';
import { backendEnabled } from '../../lib/supabase';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';

const PedidoGuiado = lazy(() => import('./PedidoGuiado'));
const PedidoConcierge = lazy(() => import('./PedidoConcierge'));

/** /pedido: 3 decisions (plan SC-05), or a message to the operation in a build without a backend. */
const Pedido: React.FC = () => {
  useDocumentTitle(pageTitle(pedido.titulo));
  const auth = useAuth();
  const [params] = useSearchParams();
  const servico = params.get('servico');
  const online = backendEnabled && auth.mode === 'backend';
  // Nobody answers a request for a driver: that is a ride
  if (online && RIDE_DRIVERS.has(servico ?? '')) return <Navigate to="/corridas" replace />;
  return <Suspense fallback={<Loading />}>{online ? <PedidoGuiado servico={servico} /> : <PedidoConcierge />}</Suspense>;
};

export default Pedido;
