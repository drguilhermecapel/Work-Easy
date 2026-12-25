/* eslint-disable react-refresh/only-export-components -- route table: the lazy pages are not exported */
import { lazy } from 'react';
import { Route } from 'react-router-dom';
import RidesGate from '../../components/RidesGate';

const Convite = lazy(() => import('../mobilidade/Convite'));
const Ensaio = lazy(() => import('../mobilidade/Ensaio'));
const Corridas = lazy(() => import('../mobilidade/Corridas'));
const RideExtras = lazy(() => import('../mobilidade/RideExtras'));
const DriverArea = lazy(() => import('../motorista/DriverArea'));
const Pedido = lazy(() => import('./Pedido'));
const Pedidos = lazy(() => import('./Pedidos'));
const ProjetoServicos = lazy(() => import('./ProjetoServicos'));
const PedidoDetalhe = lazy(() => import('./PedidoDetalhe'));
const Atendimentos = lazy(() => import('./Atendimentos'));
const MeusServicos = lazy(() => import('./MeusServicos'));
const AtendimentoDetalhe = lazy(() => import('./AtendimentoDetalhe'));

/** Client area routes, placed inside <Routes> in AppShell.tsx. */
export const clienteRoutes = (
  <>
    <Route element={<RidesGate />}>
      <Route path="/corridas/convite" element={<Convite />} />
      <Route path="/corridas" element={<Corridas />} />
      <Route path="/corridas/ensaio" element={<Ensaio />} />
      <Route path="/corridas/motorista" element={<DriverArea screen="painel" />} />
      <Route path="/motorista" element={<DriverArea />} />
      <Route path="/motorista/cadastro" element={<DriverArea screen="cadastro" />} />
      <Route path="/corridas/grupos" element={<RideExtras screen="grupos" />} />
      <Route path="/corridas/empresa" element={<RideExtras screen="empresa" />} />
      <Route path="/corridas/frota" element={<RideExtras screen="frota" />} />
      <Route path="/corridas/modalidades" element={<RideExtras screen="modalidades" />} />
      <Route path="/atendimentos/:id/mobilidade" element={<Corridas />} />
    </Route>
    <Route path="/pedido" element={<Pedido />} />
    <Route path="/meus-servicos" element={<MeusServicos />} />
    <Route path="/pedidos" element={<Pedidos />} />
    <Route path="/pedidos/projeto" element={<ProjetoServicos />} />
    <Route path="/pedidos/:id" element={<PedidoDetalhe />} />
    <Route path="/atendimentos" element={<Atendimentos />} />
    <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
  </>
);
