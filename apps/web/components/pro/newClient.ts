import { useSyncExternalStore } from 'react';
import { clearDraft, readDraft, writeDraft } from '../../lib/useDraft';
import type { ClientRow } from '../../services/proClients';
import type { ClientDraft } from './clientDraft';

// The new client on its way to the server, whatever screen the person is on by then: only one at a time, so that it is
// never saved twice, and one that did not get there is never taken for saved. Each entry says whose it is: another
// account may be using this phone when the answer arrives.

export interface NewClient {
  providerId: string;
  draft: ClientDraft;
  answer: Promise<ClientRow>;
  failed: boolean;
  /** The entries of the history where its form is (useLocation): each one is over once it is saved. */
  entries: Set<string>;
}

/** A new client as it was typed, for who leaves before it is saved (lib/useDraft.ts). The CPF or CNPJ never stays on the phone. */
const CLIENT_DRAFT = 'cliente';
const stored = (draft: ClientDraft): ClientDraft => ({ ...draft, cpfCnpj: '' });

/** The last one sent, until it is saved; the ones saved since the list was read; and the entries whose form is over. */
let state: { sent: NewClient | null; saved: readonly { providerId: string; client: ClientRow }[]; over: ReadonlySet<string> } = { sent: null, saved: [], over: new Set() };
const listeners = new Set<() => void>();
const set = (change: Partial<typeof state>) => {
  state = { ...state, ...change };
  listeners.forEach(tell => tell());
};

export const sentClient = (providerId: string): NewClient | null => (state.sent?.providerId === providerId ? state.sent : null);
/** What was typed before: what is on its way, what did not get there (never with the CPF, which could go with the next name), or a draft. */
export const typedClient = (providerId: string): ClientDraft | null => {
  const sent = sentClient(providerId);
  return sent ? (sent.failed ? stored(sent.draft) : sent.draft) : readDraft<ClientDraft>(CLIENT_DRAFT);
};

export const forgetClient = (providerId: string) => {
  clearDraft(CLIENT_DRAFT);
  if (sentClient(providerId)) set({ sent: null });
};
export const keepClient = (providerId: string, draft: ClientDraft) => {
  if (!draft.name && !draft.phone && !draft.email && !draft.notes) return forgetClient(providerId);
  writeDraft<ClientDraft>(CLIENT_DRAFT, stored(draft));
  const sent = sentClient(providerId);
  if (sent && sent.draft !== draft) set({ sent: { ...sent, draft } });
};

/** The draft stays on the phone until the answer: a page closed meanwhile offers it again. */
export const sendClient = (providerId: string, draft: ClientDraft, answer: Promise<ClientRow>, entry: string): Promise<ClientRow> => {
  // With the id it goes with: a page closed now tries again with the same one
  writeDraft<ClientDraft>(CLIENT_DRAFT, stored(draft));
  const sent: NewClient = { providerId, draft, answer, failed: false, entries: new Set([entry]) };
  set({ sent });
  answer.then(
    client => {
      // By then the draft on the phone may be of another account
      if (JSON.stringify(readDraft<ClientDraft>(CLIENT_DRAFT)) === JSON.stringify(stored(draft))) clearDraft(CLIENT_DRAFT);
      set({ sent: state.sent === sent ? null : state.sent, saved: [...state.saved, { providerId, client }], over: new Set([...state.over, ...sent.entries]) });
    },
    () => {
      if (state.sent === sent) set({ sent: { ...sent, failed: true } });
    },
  );
  return answer;
};

/** The list is read again, or the client was deleted. */
export const dropSaved = (providerId: string, id?: string) =>
  set({ saved: state.saved.filter(item => item.providerId !== providerId || (id !== undefined && item.client.id !== id)) });

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
};
export const useNewClients = (providerId: string) => {
  const { sent, saved, over } = useSyncExternalStore(subscribe, () => state);
  return {
    sent: sent?.providerId === providerId ? sent : null,
    saved: saved.filter(item => item.providerId === providerId).map(item => item.client),
    over,
  };
};
