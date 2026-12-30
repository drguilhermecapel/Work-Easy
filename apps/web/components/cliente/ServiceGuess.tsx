import { useEffect, useRef, useState, type ReactElement } from 'react';
import { findActiveOccupation } from '../../catalog';
import { palpite as t } from '../../copy/cliente/pedido';
import { useAsync } from '../../lib/useAsync';
import { aiPilotAvailable, REQUEST_ASSIST_LIMITS, suggestRequest, trackSuggestion } from '../../services/aiAssist';
import { REQUEST_CLARIFICATION_LABELS } from '../../supabase/functions/_shared/assist';
import AiConsent from '../AiConsent';
import Button from '../ui/Button';
import { cardClassRoomy } from '../ui/classes';

// Plan SC-13: the second opinion on "what do you need?", shown only when the words did not settle it. It names one
// service and the person says yes or no; nothing is sent. Closed, over the ceiling or with an error it shows
// nothing: the list and the ways out of the search are always there.

/** The person stopped typing. */
const PAUSE_MS = 1500;
/** Questions to the server per visit: below the hourly limit of the account. */
const MAX_ASKS = 3;

interface Props {
  phrase: string;
  /** `question` is the one thing the assistant missed in the phrase, in the words the site already uses. */
  onPick: (occupationSlug: string, question?: string) => void;
}

function Guess({ phrase, onPick }: Props): ReactElement | null {
  const [taskId] = useState(() => crypto.randomUUID());
  const [refused, setRefused] = useState<string | null>(null);
  const asks = useRef(0);
  const answer = useAsync(async () => {
    if (asks.current >= MAX_ASKS) return null;
    asks.current += 1;
    const suggestion = await suggestRequest(phrase, taskId).catch(() => null);
    if (suggestion) void trackSuggestion(suggestion.suggestion_id, 'shown');
    return suggestion;
  }, phrase);
  const suggestion = answer.loading ? null : answer.data;
  const occupation = findActiveOccupation(suggestion?.occupation_slug);

  if (answer.loading) return <p role="status" className="text-base text-gray-600">{t.procurando}</p>;
  if (!suggestion || !occupation || refused === phrase) return null;
  const missing = suggestion.clarification;
  return (
    <div role="status" className={`${cardClassRoomy} space-y-3`}>
      <p className="text-lg font-bold text-gray-800">{t.pergunta(occupation.name)}</p>
      <Button
        variant="simple"
        onClick={() => {
          void trackSuggestion(suggestion.suggestion_id, 'applied');
          // "When" is the third question of the screen already
          onPick(occupation.slug, missing && missing !== 'prazo' ? REQUEST_CLARIFICATION_LABELS[missing] : undefined);
        }}
      >
        {t.sim}
      </Button>
      <Button
        variant="simpleSecondary"
        onClick={() => {
          void trackSuggestion(suggestion.suggestion_id, 'rejected');
          setRefused(phrase);
        }}
      >
        {t.nao}
      </Button>
    </div>
  );
}

export default function ServiceGuess({ accountId, phrase, onPick }: Props & { accountId: string }): ReactElement | null {
  const access = useAsync(() => aiPilotAvailable('request_assist').catch(() => false), accountId);
  const [settled, setSettled] = useState('');
  const text = phrase.trim();
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  if (!access.data || settled.length < REQUEST_ASSIST_LIMITS.min) return null;
  return <AiConsent><Guess phrase={settled} onPick={onPick} /></AiConsent>;
}
