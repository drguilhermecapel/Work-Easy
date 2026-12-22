import { lazy } from 'react';

const DriveMode = lazy(() => import('./DriveMode'));
const Motorista = lazy(() => import('../mobilidade/Motorista'));

/** The two screens of the driver behind one small door, so that the first load of the site does not list their pieces. */
export default function DriverArea({ panel = false }: { panel?: boolean }) {
  return panel ? <Motorista /> : <DriveMode />;
}
