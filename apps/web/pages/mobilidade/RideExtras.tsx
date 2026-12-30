import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
import PageStatus from '../../components/PageStatus';
import { useRideSurface } from '../../lib/useRidesShown';

const SCREENS = {
  grupos: lazy(() => import('./Grupos')),
  empresa: lazy(() => import('./Empresa')),
  frota: lazy(() => import('./Frota')),
  modalidades: lazy(() => import('./Modalidades')),
  ensaio: lazy(() => import('./Ensaio')),
};

/**
 * The advanced ride screens, behind one small door: few people open them, and the first load of the site is everyone's.
 * With a backend they answer only while the server shows them (surface_ride_extras, surface_ensaio; plan CP-13);
 * otherwise their addresses open the ride screen.
 */
export default function RideExtras({ screen }: { screen: keyof typeof SCREENS }) {
  const { shown, loading } = useRideSurface(screen === 'ensaio' ? 'ensaio' : 'rideExtras');
  const Screen = SCREENS[screen];
  if (shown) return <Screen />;
  return loading ? <PageStatus /> : <Navigate to="/corridas" replace />;
}
