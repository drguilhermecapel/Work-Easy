import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, MessageCircle, PenLine } from 'lucide-react';
import { features } from '../../config/features';
import { busca } from '../../copy/cliente/busca';
import { useAuth } from '../../contexts/AuthContext';
import { logSearchMiss, trackStep } from '../../lib/journey';
import { phraseState } from '../../lib/requestEntry';
import { conciergeLink } from '../../pages/cliente/concierge';
import { externalLinkProps } from '../../platform/external';
import Button from '../ui/Button';
import { simpleButton, simpleSecondaryButton } from '../ui/classes';
import RideShortcut from './RideShortcut';
import WorkShortcut from './WorkShortcut';

// Plan SC-02: a search never ends on a screen without a way forward. With no result the person can talk to someone on
// WhatsApp (only when a number is configured) or browse every service. A phrase that asks for a ride gets the way there.

/** After this pause the words count as a search (plan SC-14). */
const SETTLED_MS = 1500;

interface FallbackProps {
  /** What the person typed. */
  query: string;
  /** The list of every service is already under the answer (/categorias): it is pointed at, not linked. */
  listBelow?: boolean;
  /** "Conte com suas palavras", only on the old request form: it keeps the text as the description. */
  onDescribe?: (text: string) => void;
}

const SearchFallback: React.FC<FallbackProps> = ({ query, listBelow = false, onDescribe }) => {
  const text = query.trim();
  const number = features.conciergeWhatsApp;
  return (
    <div role="status" className="space-y-3">
      <p className="text-base font-semibold text-gray-800">{busca.empty.title(text)}</p>
      {onDescribe && (
        <Button variant="simpleSecondary" onClick={() => onDescribe(text)}>
          <PenLine size={20} aria-hidden="true" className="shrink-0" />
          {busca.empty.describe}
        </Button>
      )}
      {number && (
        <a {...externalLinkProps(conciergeLink(number, busca.empty.personMessage(text)))} className={`${simpleButton} no-underline`}>
          <MessageCircle size={20} aria-hidden="true" className="shrink-0" />
          {busca.empty.person}
        </a>
      )}
      {listBelow ? (
        <p className="text-base text-gray-700">{busca.empty.listBelow}</p>
      ) : (
        <Link to="/categorias" state={phraseState(text)} className={`${simpleSecondaryButton} no-underline`}>
          <LayoutGrid size={20} aria-hidden="true" className="shrink-0" />
          {busca.all}
        </Link>
      )}
    </div>
  );
};

interface ExitsProps extends FallbackProps {
  /** The phrase asks for a ride: the way to the rides comes first, and it is an answer. Never while the site has none (DD238). */
  ride: boolean;
  /** The same for who looks for work. */
  work?: boolean;
  /** No service was found. */
  empty: boolean;
}

/** What the new search shows above its results, in one chunk asked for only while the switch is on. */
const SearchExits: React.FC<ExitsProps> = ({ ride, work = false, empty, ...fallback }) => {
  const { isAuthenticated } = useAuth();
  const text = fallback.query.trim();
  const lost = empty && !ride && !work;
  // Measured once the person stops typing: half a word is not a search with no result
  useEffect(() => {
    // Who looks for work is not on the way to a request
    if (work) return;
    const timer = setTimeout(() => {
      trackStep('pedido', 'busca', 'done', { hasAccount: isAuthenticated, uiVersion: 'nova' });
      if (!lost) return;
      trackStep('pedido', 'sem_resultado', 'done', { hasAccount: isAuthenticated, uiVersion: 'nova' });
      logSearchMiss(text);
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  }, [text, lost, work, isAuthenticated]);
  return (
    <>
      {ride && <div role="status"><RideShortcut /></div>}
      {work && <div role="status"><WorkShortcut /></div>}
      {lost && <SearchFallback {...fallback} />}
    </>
  );
};

export default SearchExits;
