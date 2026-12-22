import { lazy } from 'react';

const SCREENS = {
  grupos: lazy(() => import('./Grupos')),
  empresa: lazy(() => import('./Empresa')),
  frota: lazy(() => import('./Frota')),
  modalidades: lazy(() => import('./Modalidades')),
};

/** The ride screens out of the menu, behind one small door: few people open them, and the first load of the site is everyone's. */
export default function RideExtras({ screen }: { screen: keyof typeof SCREENS }) {
  const Screen = SCREENS[screen];
  return <Screen />;
}
