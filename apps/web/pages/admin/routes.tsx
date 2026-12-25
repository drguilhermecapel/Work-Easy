/* eslint-disable react-refresh/only-export-components -- route table: the lazy pages are not exported */
import { lazy } from 'react';
import { Route } from 'react-router-dom';

const RidePilot = lazy(() => import('./RidePilot'));
const RideParties = lazy(() => import('./RideParties'));
const RideModes = lazy(() => import('./RideModes'));
const RideUsage = lazy(() => import('./RideUsage'));
const RideScoreboard = lazy(() => import('./RideScoreboard'));
const RideTariffs = lazy(() => import('./RideTariffs'));
const RideActivation = lazy(() => import('./RideActivation'));
const OperacaoCorridas = lazy(() => import('../mobilidade/Operacao'));
const AdminLayout = lazy(() => import('./AdminLayout'));
const Hoje = lazy(() => import('./Hoje'));
const Painel = lazy(() => import('./Painel'));
const Prestadores = lazy(() => import('./Prestadores'));
const PrestadorDetalhe = lazy(() => import('./PrestadorDetalhe'));
const Disputas = lazy(() => import('./Disputas'));
const Pagamentos = lazy(() => import('./Pagamentos'));
const Configuracoes = lazy(() => import('./Configuracoes'));
const Ligado = lazy(() => import('./Ligado'));
const Auditoria = lazy(() => import('./Auditoria'));
const Lgpd = lazy(() => import('./Lgpd'));
const Denuncias = lazy(() => import('./Denuncias'));

/** Administration routes, placed inside <Routes> in AdminArea.tsx. */
export const adminRoutes = (
  <Route path="/admin" element={<AdminLayout />}>
    <Route index element={<Hoje />} />
    <Route path="painel" element={<Painel />} />
    <Route path="corridas/piloto" element={<RidePilot />} />
    <Route path="corridas/contas" element={<RideParties />} />
    <Route path="corridas/modalidades" element={<RideModes />} />
    <Route path="corridas/placar" element={<RideScoreboard />} />
    <Route path="corridas/tarifas" element={<RideTariffs />} />
    <Route path="corridas/uso" element={<RideUsage />} />
    <Route path="corridas/liberacao" element={<RideActivation />} />
    <Route path="corridas" element={<OperacaoCorridas />} />
    <Route path="prestadores" element={<Prestadores />} />
    <Route path="prestadores/:id" element={<PrestadorDetalhe />} />
    <Route path="disputas" element={<Disputas />} />
    <Route path="denuncias" element={<Denuncias />} />
    <Route path="pagamentos" element={<Pagamentos />} />
    <Route path="ligado" element={<Ligado />} />
    <Route path="configuracoes" element={<Configuracoes />} />
    <Route path="auditoria" element={<Auditoria />} />
    <Route path="lgpd" element={<Lgpd />} />
  </Route>
);
