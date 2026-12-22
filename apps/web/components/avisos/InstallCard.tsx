import React, { useState } from 'react';
import { Share, SquarePlus } from 'lucide-react';
import Button from '../ui/Button';
import { cardClassRoomy } from '../ui/classes';
import { avisos } from '../../copy/comum/avisos';
import { cardPaused, pauseCard } from '../../lib/cardPause';
import { clearInstallPrompt, installPrompt } from '../../platform/installPrompt';
import { isInstalled, needsInstallForPush } from '../../platform/install';

const t = avisos.instalar;

const Step: React.FC<{ number: number; icon: React.ReactNode; children: React.ReactNode }> = ({ number, icon, children }) => (
  <li className="flex items-center gap-3 text-base text-gray-800">
    <span aria-hidden="true" className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
      {icon}
    </span>
    <span>
      <span className="font-semibold">{number}.</span> {children}
    </span>
  </li>
);

/** The two taps that put the site on the home screen of an iPhone, where no button can do it. */
export const IphoneSteps: React.FC = () => (
  <>
    <ol className="space-y-3">
      <Step number={1} icon={<Share size={24} />}>{t.passo1}</Step>
      <Step number={2} icon={<SquarePlus size={24} />}>{t.passo2}</Step>
    </ol>
    <p className="text-base text-gray-700">{t.depoisDisso}</p>
  </>
);

/** Offers the home screen, at most once every 30 days; nothing where the site is installed or the browser cannot. */
const InstallCard: React.FC = () => {
  const [visible, setVisible] = useState(() => !isInstalled() && !cardPaused('instalar'));
  const iphone = needsInstallForPush();
  if (!visible || (!iphone && !installPrompt())) return null;

  const close = () => {
    pauseCard('instalar');
    setVisible(false);
  };
  const install = async () => {
    const offer = installPrompt();
    // A prompt works once, whatever the answer
    clearInstallPrompt();
    close();
    await offer?.prompt();
  };

  return (
    <section aria-labelledby="instalar-titulo" className={`${cardClassRoomy} space-y-4`}>
      <h2 id="instalar-titulo" className="text-lg font-bold text-gray-800">{t.title}</h2>
      <p className="text-base text-gray-700">{iphone ? t.iphoneTexto : t.texto}</p>
      {iphone ? <IphoneSteps /> : <Button variant="simple" onClick={() => void install()}>{t.botao}</Button>}
      <Button variant="simpleSecondary" onClick={close}>{avisos.depois}</Button>
    </section>
  );
};

export default InstallCard;
