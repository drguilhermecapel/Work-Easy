import { useState } from 'react';
import { Navigation } from 'lucide-react';
import BottomSheet from '../../components/ui/BottomSheet';
import Button from '../../components/ui/Button';
import { motorista } from '../../copy/corrida/motorista';
import { navApps, openNav, rememberedNav, type NavApp } from '../../platform/driverNav';

const t = motorista.navegar;

/** "Navegar": asks for the app once, then opens it in one tap. */
export default function NavButton({ point, main, onOpen }: { point: { lat: number; lng: number }; main: boolean; onOpen: () => void }) {
  const [app, setApp] = useState(rememberedNav);
  const [choosing, setChoosing] = useState(false);
  const open = (choice: NavApp) => {
    openNav(choice, point);
    setApp(choice);
    setChoosing(false);
    onOpen();
  };
  return <>
    <Button variant={main ? 'simple' : 'simpleSecondary'} onClick={() => app ? open(app) : setChoosing(true)}>
      <Navigation size={20} aria-hidden="true" /> {t.acao}
    </Button>
    {app && <Button variant="simpleSecondary" onClick={() => setChoosing(true)}>{t.trocar}</Button>}
    <BottomSheet open={choosing} title={t.titulo} onClose={() => setChoosing(false)}>
      <div className="space-y-3">
        <p>{t.aviso}</p>
        {navApps().map(choice => <Button key={choice} variant="simpleSecondary" onClick={() => open(choice)}>{t[choice]}</Button>)}
      </div>
    </BottomSheet>
  </>;
}
