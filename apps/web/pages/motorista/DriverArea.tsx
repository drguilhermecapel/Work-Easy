import { lazy } from 'react';

const DriveMode = lazy(() => import('./DriveMode'));
const Signup = lazy(() => import('./Signup'));
const Motorista = lazy(() => import('../mobilidade/Motorista'));

/** The screens of the driver behind one small door, so that the first load of the site does not list their pieces. */
export default function DriverArea({ screen }: { screen?: 'painel' | 'cadastro' }) {
  return screen === 'painel' ? <Motorista /> : screen === 'cadastro' ? <Signup /> : <DriveMode />;
}
