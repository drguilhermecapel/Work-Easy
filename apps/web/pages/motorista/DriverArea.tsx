import { lazy } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { motorista as t } from '../../copy/corrida/motorista';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { useJourney } from '../../lib/useJourney';
import DriverDoor from './DriverDoor';

const DriveMode = lazy(() => import('./DriveMode'));
const Signup = lazy(() => import('./Signup'));
const Motorista = lazy(() => import('../mobilidade/Motorista'));

/**
 * The addresses of the driver behind one small door, so that the first load of the site does not list their pieces. All of
 * them open the simple screens, with whatever a notice put in the address. The full panel is for who asks for it with
 * `completo=1`; the demo and the old screens (`ui_journeys.motorista`) are sent there by that name, so that no two
 * addresses send a person back and forth.
 */
export default function DriverArea({ screen }: { screen?: 'painel' | 'cadastro' }) {
  useDocumentTitle(pageTitle(t.titulo));
  const { mode } = useAuth();
  const { search } = useLocation();
  const { isNew } = useJourney('motorista');
  const simple = isNew && mode !== 'demo';
  if (screen === 'painel') {
    const full = new URLSearchParams(search).get('completo') === '1';
    return simple && !full ? <Navigate to={'/motorista' + search} replace /> : <Motorista />;
  }
  if (!simple) return <Navigate to="/corridas/motorista?completo=1" replace />;
  return <DriverDoor>{screen === 'cadastro' ? <Signup /> : <DriveMode />}</DriverDoor>;
}
