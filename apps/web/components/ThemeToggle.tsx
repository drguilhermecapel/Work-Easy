import React, { useState, useSyncExternalStore } from 'react';
import { activeTheme, setTheme, subscribeTheme } from '../lib/theme';
import { kit } from '../copy/comum/kit';
import SwitchRow from './ui/SwitchRow';

/** Switch between the light theme and the experimental dark one; the choice stays in this browser. */
const ThemeToggle: React.FC<{ className?: string }> = ({ className }) => {
  // What the page shows, not what was asked: the two differ when the stylesheet could not be fetched
  const dark = useSyncExternalStore(subscribeTheme, activeTheme, () => 'light' as const) === 'dark';
  const [failed, setFailed] = useState(false);
  const toggle = () => {
    const next = dark ? 'light' : 'dark';
    setFailed(false);
    void setTheme(next).then(shown => setFailed(shown !== next));
  };
  return (
    <>
      <SwitchRow label={kit.theme.label} on={dark} onToggle={toggle} className={className} />
      {failed && <p role="alert" className="px-4 text-base text-red-700">{kit.theme.failed}</p>}
    </>
  );
};

export default ThemeToggle;
