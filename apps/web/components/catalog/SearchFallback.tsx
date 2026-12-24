import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CarFront, LayoutGrid, MessageCircle, PenLine } from 'lucide-react';
import { features } from '../../config/features';
import { busca } from '../../copy/cliente/busca';
import { useAuth } from '../../contexts/AuthContext';
import { logSearchMiss, trackStep } from '../../lib/journey';
import { rideEntryPath } from '../../lib/rideEntry';
import { readRequestDraft, saveRequestDraft } from '../../lib/requestDraft';
import { conciergeLink } from '../../pages/cliente/concierge';
import { externalLinkProps } from '../../platform/external';
import Button from '../ui/Button';
import { secondaryButton } from '../ui/classes';

// Plan SC-02: a search never ends on a screen without a way forward. With no result the person can tell the
// request in their own words (it goes to /pedido as the description), talk to a person on WhatsApp (only when
// a number is configured) or browse every service. A phrase that asks for a ride gets the shortcut to /corridas.

/** After this pause the words count as a search (plan SC-14). */
const SETTLED_MS = 1500;

const exitShape = 'w-full justify-start text-left min-h-12';
const exit = `${secondaryButton} ${exitShape}`;

interface FallbackProps {
  /** What the person typed. */
  query: string;
  /**
   * Where "Conte com suas palavras" goes. Without it the text is kept as the description of the request draft
   * and the link opens /pedido; on the request screen itself the screen passes its own handler, or null to leave it out.
   */
  onDescribe?: ((text: string) => void) | null;
}

export function SearchFallback({ query, onDescribe }: FallbackProps) {
  const text = query.trim();
  const number = features.conciergeWhatsApp;
  const person = number ? externalLinkProps(conciergeLink(number, busca.empty.personMessage(text))) : null;
  return (
    <div role="status" className="space-y-3">
      <p className="font-semibold text-gray-800">{busca.empty.title(text)}</p>
      <p className="text-base text-gray-600">{busca.empty.lead}</p>
      <ul className="space-y-2">
        {onDescribe !== null && <li>
          {onDescribe ? (
            <Button variant="secondary" className={exitShape} onClick={() => onDescribe(text)}>
              <PenLine size={18} aria-hidden="true" className="shrink-0" />
              <span className="text-base">{busca.empty.describe}</span>
            </Button>
          ) : (
            <Link
              to="/pedido"
              className={exit}
              onClick={() => saveRequestDraft({ ...readRequestDraft(), description: text })}
            >
              <PenLine size={18} aria-hidden="true" className="shrink-0" />
              <span>
                <span className="block text-base">{busca.empty.describe}</span>
                <span className="block text-base font-normal text-gray-500">{busca.empty.describeHint}</span>
              </span>
            </Link>
          )}
        </li>}
        {person && (
          <li>
            <a {...person} className={exit}>
              <MessageCircle size={18} aria-hidden="true" className="shrink-0" />
              <span>
                <span className="block text-base">{busca.empty.person}</span>
                <span className="block text-base font-normal text-gray-500">{busca.empty.personHint}</span>
              </span>
            </a>
          </li>
        )}
        <li>
          <Link to="/categorias" className={exit}>
            <LayoutGrid size={18} aria-hidden="true" className="shrink-0" />
            <span className="text-base">{busca.empty.all}</span>
          </Link>
        </li>
      </ul>
    </div>
  );
}

/** Shortcut for "táxi", "uber", "corrida"...: the same entry the Home uses, without sending the words as a destination. */
export function RideShortcut() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
      <p className="text-sm font-semibold text-gray-800">{busca.ride.title}</p>
      <Link to={rideEntryPath('')} className={`${secondaryButton} min-h-11`}>
        <CarFront size={18} aria-hidden="true" className="shrink-0" />
        <span>{busca.ride.action}</span>
      </Link>
    </div>
  );
}

interface ExitsProps extends FallbackProps {
  /** The phrase asks for a ride: the shortcut comes first. */
  ride: boolean;
  /** Nothing was found: the exits are shown. */
  empty: boolean;
}

/** What the new search adds above its results, in one chunk asked for only while the switch is on. */
export default function SearchExits({ ride, empty, ...fallback }: ExitsProps) {
  const { isAuthenticated } = useAuth();
  const text = fallback.query.trim();
  // Measured once the person stops typing: half a word is not a search with no result
  useEffect(() => {
    const timer = setTimeout(() => {
      trackStep('pedido', 'busca', 'done', { hasAccount: isAuthenticated, uiVersion: 'nova' });
      if (!empty || ride) return;
      trackStep('pedido', 'sem_resultado', 'done', { hasAccount: isAuthenticated, uiVersion: 'nova' });
      logSearchMiss(text);
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  }, [text, empty, ride, isAuthenticated]);
  return (
    <>
      {ride && <RideShortcut />}
      {empty && <SearchFallback {...fallback} />}
    </>
  );
}
