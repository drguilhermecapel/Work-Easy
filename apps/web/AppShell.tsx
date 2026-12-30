import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, matchPath, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import DemoBanner from './components/DemoBanner';
import PreviewBanner from './components/PreviewBanner';
import SiteFooter from './components/SiteFooter';
import BottomNav from './components/BottomNav';
import PageStatus from './components/PageStatus';
import PwaUpdateNotice from './components/PwaUpdateNotice';
import { features } from './config/features';
import { watchSwitches } from './lib/watchSwitches';
import { backendRoutes, demoRoutes, futureRoutes } from './pages/prototype/routes';
import { legalRoutes } from './pages/legal/routes';
import { contaRoutes } from './pages/conta/routes';
import { clienteRoutes } from './pages/cliente/routes';
import { proRoutes } from './pages/pro/routes';
import { publicoRoutes } from './pages/publico/routes';
import { cuidadoRoutes } from './pages/cuidado/routes';
import { captacaoRoutes } from './pages/captacao/routes';
import { plantoesRoutes } from './pages/pro/plantoes/routes';
import AccessibilityLayer, { MAIN_ID } from './components/AccessibilityLayer';
import RoutePrefetcher from './components/RoutePrefetcher';
import { HandoffReady } from './components/HandoffMarks';
import ToastProvider from './components/ui/ToastProvider';

// Each page is a separate chunk, so the first load only ships what it shows
const TeamShifts = lazy(() => import('./pages/plantoes/Plantoes'));
const AdminArea = lazy(() => import('./pages/admin/AdminArea'));
const Home = lazy(() => import('./pages/Home'));
// The kit showcase (plan FD-06) exists only in the preview and journey builds: the constant drops it from the site
const Vitrine =
  import.meta.env.VITE_PREVIEW === '1' || import.meta.env.VITE_SHOWCASE === '1' ? lazy(() => import('./pages/dev/Vitrine')) : null;
const Categories = lazy(() => import('./pages/Categories'));
const AreaPage = lazy(() => import('./pages/AreaPage'));
const OccupationPage = lazy(() => import('./pages/OccupationPage'));
const OccupationNeighborhoodPage = lazy(() => import('./pages/OccupationNeighborhoodPage'));

const PageFallback: React.FC = () => <PageStatus variant="skeleton" />;

// Every screen under /corridas (the order, the driver panel, groups, company, fleet, modes, invitations), the driver's own
// screen and the trip of a booking get the compact header, which leaves more room for the map
const mobilityScreens = ['/corridas/*', '/motorista/*', '/atendimentos/:id/mobilidade'];

/** Layout and routes, independent of the router flavour (browser, hash or memory). */
const AppShell: React.FC = () => {
  const { pathname } = useLocation();
  // Here and not in a page: an app that stays open forgets the switches it read, and the next screen asks again
  useEffect(() => watchSwitches(() => undefined), []);
  const inMobility = mobilityScreens.some(path => matchPath(path, pathname));
  // max-md:pb-14 keeps the footer and the end of a page clear of the BottomNav (3.5rem tall)
  // ToastProvider is outside the routes, so a message survives the navigation that follows it
  return <ToastProvider><div className="min-h-screen bg-gray-50 font-sans max-md:pb-14 print:pb-0">
    <AccessibilityLayer />
    <RoutePrefetcher />
    {/* Build-time constant: without VITE_PREVIEW=1 the bundler drops the strip and its module (plan FD-02) */}
    {import.meta.env.VITE_PREVIEW === '1' && <PreviewBanner />}
    <DemoBanner />
    <Navbar compact={inMobility} key={inMobility ? pathname : 'site'} />
    <main id={MAIN_ID} tabIndex={-1} className="outline-hidden">
      <Suspense fallback={<PageFallback />}>
        {matchPath('/admin/*', pathname) ? <AdminArea /> : <Routes>
          <Route path="/" element={<Home />} />
          {Vitrine && <Route path="/vitrine" element={<Vitrine />} />}
          <Route path="/categorias" element={<Categories />} />
          <Route path="/categorias/:slug" element={<AreaPage />} />
          <Route path="/servicos/:slug" element={<OccupationPage />} />
          <Route path="/servicos/:slug/:bairro" element={<OccupationNeighborhoodPage />} />
          {/* The iOS store bundle contains only the live routes and redirects. The compile-time
              value lets the bundler drop both the demo and the future-feature screens. */}
          {import.meta.env.VITE_STORE_BUILD === 'ios'
            ? backendRoutes
            : features.backendEnabled ? <>{backendRoutes}{futureRoutes}</> : demoRoutes}
          {legalRoutes}
          {/* MVP areas: each block lazy-loads its pages (pages/<área>/routes.tsx) */}
          {contaRoutes}
          {clienteRoutes}
          {proRoutes}
          <Route path="/plantoes" element={<TeamShifts />} />
          <Route path="/plantoes/gestao" element={<TeamShifts manager />} />
          {publicoRoutes}
          {/* The care line is not part of a store build (docs/DECISOES.md, D12): its addresses fall to the catch-all */}
          {features.careLineInBuild && cuidadoRoutes}
          {features.careLineInBuild && plantoesRoutes}
          {captacaoRoutes}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>}
        {/* Tells index.tsx that the page of the route is in, so the static HTML can give way to it (lib/staticHandoff.tsx) */}
        <HandoffReady />
      </Suspense>
    </main>

    <SiteFooter />
    <BottomNav />
    <PwaUpdateNotice />
  </div></ToastProvider>;
};

export default AppShell;
