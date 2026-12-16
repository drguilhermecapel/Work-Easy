import React, { useState, useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { activeTheme, setTheme, subscribeTheme } from '../lib/theme';

/** Switch between the light theme and the experimental dark one; the choice stays in this browser. */
const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  // What the page shows, not what was asked: the two differ when the stylesheet could not be fetched
  const dark = useSyncExternalStore(subscribeTheme, activeTheme, () => 'light' as const) === 'dark';
  const [failed, setFailed] = useState(false);
  const Icon = dark ? Sun : Moon;
  return (
    <div className={`flex flex-col items-center ${className}`.trim()}>
      <button
        type="button"
        aria-pressed={dark}
        className="inline-flex min-h-11 items-center justify-center gap-2 px-3 text-xs text-gray-500 hover:text-primary"
        onClick={() => {
          const next = dark ? 'light' : 'dark';
          setFailed(false);
          void setTheme(next).then(shown => setFailed(shown !== next));
        }}
      >
        <Icon size={14} aria-hidden="true" />
        Tema escuro (experimental)
      </button>
      {failed && <p role="alert" className="text-xs text-gray-500">Não foi possível carregar o tema escuro agora. Tente de novo.</p>}
    </div>
  );
};

export default ThemeToggle;
