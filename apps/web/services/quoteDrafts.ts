import { clearDraft } from '../lib/useDraft';
import type { QuoteOutcome, QuoteRow } from './quotes';

// Quotes typed and not saved yet, and quotes on their way to the server (pages/pro/Orcamentos.tsx). Each one has its id
// from the start: who leaves the screen and comes back, taps again or begins another one never mixes two of them, nor
// makes one twice.

export interface ItemDraft {
  key: number;
  description: string;
  quantity: string;
  price: string;
}

/** Each new quote as it was typed, by its id, for who leaves the screen before saving it (lib/useDraft.ts). */
export const QUOTE_DRAFT = 'orcamento:';
export interface QuoteClient {
  id: string;
  name: string;
  phone: string;
  /** Taken from the saved quote, or picked for one: the name may be corrected or made shorter there. */
  settled?: boolean;
}
export interface QuoteTyped {
  title: string;
  client: QuoteClient | null;
  clientName: string;
  /** Typed by hand; null while it is the one of the client. */
  clientPhone: string | null;
  items: ItemDraft[];
  /** One item that is the service itself: only its price is asked. */
  short: boolean;
  validUntil: string;
  notes: string;
  /** Sent at least once: the server may have it although no answer came, so it keeps its id and is never a new one. */
  tried?: boolean;
}

/** The quotes on their way to the server, by id. One that did not get there stays, for the list to tell it. */
export const onTheirWay = new Map<string, { providerId: string; values: QuoteTyped; send: boolean; theirs: boolean; answer: Promise<QuoteOutcome>; failed?: boolean }>();
/** What the server answered here about each quote: the list may have been read before it. */
export const latest = new Map<string, QuoteRow>();

export const forget = (id: string) => {
  onTheirWay.delete(id);
  latest.delete(id);
  clearDraft(QUOTE_DRAFT + id);
};
/** Runs with each answer, wherever the person is by then. */
export const settle = (id: string, outcome: QuoteOutcome): QuoteOutcome => {
  const sent = onTheirWay.get(id);
  // A draft that could not be sent is in the list as a draft
  if (sent && outcome.error && (!outcome.quote || sent.theirs)) sent.failed = true;
  else onTheirWay.delete(id);
  if (outcome.quote) {
    latest.set(id, outcome.quote);
    clearDraft(QUOTE_DRAFT + id);
  }
  return outcome;
};
