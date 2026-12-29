import { formatPhoneBR } from '../../lib/phone';
import { listMyBookings, type BookingView } from '../../services/proAgenda';
import { countBookingsByClient, formatCpfCnpj, listClients, type ClientRow } from '../../services/proClients';
import { listQuotes, type QuoteRow } from '../../services/quotes';

// What both screens of "Clientes" use (the old one and the simple one).

export interface ClientDraft {
  id?: string;
  /** The id a new client was sent with (services/proClients.ts). */
  newId?: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  /** CPF or CNPJ for charges, as shown in the field (masked). */
  cpfCnpj: string;
  /** An entry linked to a platform account: its document is not the provider's to change (the database refuses it). */
  documentLocked: boolean;
  hasDocument: boolean;
}

export const EMPTY_CLIENT: ClientDraft = { name: '', phone: '', email: '', notes: '', cpfCnpj: '', documentLocked: false, hasDocument: false };

export const clientDraftOf = (client: ClientRow): ClientDraft => ({
  id: client.id,
  name: client.name,
  phone: formatPhoneBR(client.phone),
  email: client.email ?? '',
  notes: client.notes ?? '',
  cpfCnpj: formatCpfCnpj(client.cpf_cnpj),
  documentLocked: client.client_id !== null,
  hasDocument: Boolean(client.cpf_cnpj),
});

/** The document goes to the server only when the person changed it (an empty text clears it); undefined leaves it alone. */
export const changedDocument = (draft: ClientDraft, initial: ClientDraft): string | undefined => {
  const typed = draft.cpfCnpj.trim();
  return draft.documentLocked || typed === initial.cpfCnpj ? undefined : typed;
};

export const loadClients = async (providerId: string) => {
  const [list, bookings, historyBookings, historyQuotes] = await Promise.all([
    listClients(providerId),
    countBookingsByClient(providerId),
    // The history is a convenience: when it cannot be read the list still works
    listMyBookings(providerId).catch((): BookingView[] => []),
    listQuotes(providerId).catch((): QuoteRow[] => []),
  ]);
  return {
    list,
    historyBookings,
    historyQuotes,
    /** The clients with a job or a quote: the database refuses to delete them, so the history keeps its client. */
    withHistory: new Set([...Object.keys(bookings), ...historyQuotes.flatMap(quote => quote.provider_client_id ?? [])]),
  };
};

/** By name or by the numbers of the phone, as the person types. */
export const searchClients = (list: readonly ClientRow[], typed: string): ClientRow[] => {
  const term = typed.trim().toLowerCase();
  return list.filter(client => !term || client.name.toLowerCase().includes(term) || (client.phone ?? '').includes(term.replace(/\D/g, '') || '\u0000'));
};
