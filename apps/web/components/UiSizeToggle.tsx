import React, { useSyncExternalStore } from 'react';
import { activeUiSize, setUiSize, subscribeUiSize } from '../lib/uiSize';
import { kit } from '../copy/comum/kit';
import SwitchRow from './ui/SwitchRow';

/** "Letras e botões maiores": a switch for every screen; the choice stays in this browser (lib/uiSize.ts). */
const UiSizeToggle: React.FC<{ className?: string }> = ({ className }) => {
  const large = useSyncExternalStore(subscribeUiSize, activeUiSize, () => 'normal' as const) === 'large';
  return <SwitchRow label={kit.uiSize} on={large} onToggle={() => setUiSize(large ? 'normal' : 'large')} className={className} />;
};

export default UiSizeToggle;
