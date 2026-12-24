import React, { useSyncExternalStore } from 'react';
import { activeUiSize, setUiSize, subscribeUiSize } from '../lib/uiSize';
import { kit } from '../copy/comum/kit';

/** "Letras e botões maiores": a switch for every screen; the choice stays in this browser (lib/uiSize.ts). */
const UiSizeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const large = useSyncExternalStore(subscribeUiSize, activeUiSize, () => 'normal' as const) === 'large';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={large}
      className={`inline-flex min-h-11 items-center justify-center gap-2 px-3 text-xs text-gray-500 hover:text-primary ${className}`.trim()}
      onClick={() => setUiSize(large ? 'normal' : 'large')}
    >
      {kit.uiSize.label}
      {/* The state is seen here and heard from aria-checked, so it stays out of the name */}
      <span aria-hidden="true" className="font-semibold">{large ? kit.uiSize.on : kit.uiSize.off}</span>
    </button>
  );
};

export default UiSizeToggle;
