import React, { useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { legalDocsFor } from '../config/legal';
import { useAuth } from '../contexts/AuthContext';
import { inTask } from '../lib/inTask';
import { currentMarket } from '../lib/market';
import { activeTheme, subscribeTheme } from '../lib/theme';
import CompanyDetails from './CompanyDetails';
import ThemeToggle from './ThemeToggle';
import UiSizeToggle from './UiSizeToggle';

// min-h-11: each link is a 44 px tall target on a phone (plan, section 3, rule 9)
const LINK = 'inline-flex min-h-11 min-w-11 items-center justify-center underline hover:text-primary';

/**
 * Footer of every page, kept to what has to be there (DD237): help and the legal texts, the larger letters, and
 * who the company is and how to reach it (Decreto 7.962/2013, art. 2: easy to see). In the middle of a task only the
 * way to the help page and the name of the company stay: the help page repeats the channels. The dark theme is turned on in Minha conta; here it only shows to whoever has it on, to turn
 * it off. The way to work is on the Home and in the menu, and the way to delete the account is in Minha conta, in the
 * SAC and in the privacy text.
 */
const SiteFooter: React.FC = () => {
  const demo = useAuth().mode === 'demo';
  const busy = inTask(useLocation().pathname);
  const dark = useSyncExternalStore(subscribeTheme, activeTheme, () => 'light' as const) === 'dark';
  // Help first: the legal texts are listed the other way round in config/legal.ts
  const docs = [...legalDocsFor(currentMarket().country)].reverse().filter(doc => !busy || doc.id === 'sac');

  return (
    <footer className="mt-10 border-t border-gray-200 bg-white px-4 py-6 text-center text-base text-gray-600 print:hidden">
      <nav aria-label="Rodapé" className="flex flex-wrap justify-center gap-x-6">
        {docs.map(doc => (
          <Link key={doc.id} to={doc.route} className={LINK}>
            {doc.label}
          </Link>
        ))}
      </nav>
      {!busy && (
        <div className="mb-2 flex flex-wrap items-start justify-center gap-x-2">
          <UiSizeToggle />
          {dark && <ThemeToggle />}
        </div>
      )}
      {!demo && <CompanyDetails channels={!busy} />}
      {!busy && <p>© {new Date().getFullYear()} WorkEasy{demo && '. Protótipo de demonstração.'}</p>}
    </footer>
  );
};

export default SiteFooter;
