import { useRef, useState } from 'react';
import { AppError, errorMessage } from '../../lib/errors';
import { formatPhoneBR } from '../../lib/phone';
import { todayInSaoPaulo } from '../../lib/timezone';
import { createCharge, listMyPayments, type ChargeResult, type PaymentMethod, type PaymentRow, type PaymentStatus } from '../../services/charges';
import { listMyBookings, type BookingView } from '../../services/proAgenda';
import { getMyPaymentAccount } from '../../services/proBilling';
import { listClients, saveClient, saveClientDocument, type ClientRow } from '../../services/proClients';
import { csvFileName, downloadCsv, paymentsCsv } from '../../services/proExport';
import { listQuotes } from '../../services/quotes';
import { accountState } from './earnings';
import { useProvider } from './proContext';

// What both screens of "Cobranças" do (the old one and the simple one): what can be charged, who pays and the sending.

const CHARGEABLE: BookingView['status'][] = ['accepted', 'in_progress', 'completed'];
/** Payments where the money came in: the item must not be charged again (charges-create refuses it too). */
export const PAID: PaymentStatus[] = ['confirmed', 'received', 'held', 'released'];
/** Payments the provider received: the service can be invoiced (the app only links to the issuer, it never issues). */
export const INVOICEABLE: PaymentStatus[] = ['confirmed', 'received', 'released'];
export const METHODS: PaymentMethod[] = ['pix', 'boleto', 'credit_card', 'undefined'];

export const loadCharges = async (providerId: string) => {
  const [payments, account, bookings, quotes, clients] = await Promise.all([
    listMyPayments(providerId),
    getMyPaymentAccount(providerId),
    listMyBookings(providerId),
    listQuotes(providerId),
    listClients(providerId),
  ]);
  const paid = payments.filter(item => PAID.includes(item.status));
  const isPaid = (kind: 'booking_id' | 'quote_id', id: string) => paid.some(item => item[kind] === id);
  return {
    payments,
    account: accountState(account, Date.now()),
    bookings: bookings.filter(item => item.origin === 'own' && CHARGEABLE.includes(item.status) && !isPaid('booking_id', item.id)),
    quotes: quotes.filter(item => item.status === 'accepted' && !isPaid('quote_id', item.id)),
    /** Who each payment is from, by the id of its booking or quote. */
    payers: new Map([...bookings.map(item => [item.id, item.clientName] as const), ...quotes.map(item => [item.id, item.client_name ?? item.title] as const)]),
    clients,
    today: todayInSaoPaulo(),
  };
};

export type ChargesData = Awaited<ReturnType<typeof loadCharges>>;

/** `labels` are the words of the screen the file is downloaded from. */
export const exportPayments = (payments: PaymentRow[], labels: Parameters<typeof paymentsCsv>[1]) =>
  downloadCsv(csvFileName('cobrancas', todayInSaoPaulo()), paymentsCsv(payments, labels));

export const NEW_CLIENT = 'new';

type FieldId = 'cob-alvo' | 'cob-cliente' | 'cob-documento';
/** A problem with one field of the form: shown next to it, tied to it (aria-describedby, aria-invalid), and the field gets the focus. */
interface Problem {
  field: FieldId;
  message: string;
}

interface Options {
  data: ChargesData;
  /** "booking:<id>" or "quote:<id>"; empty while the person has not chosen. */
  initialTarget: string;
  /** What is said under a field without an answer; for a document that is not one, by default what the service says. */
  problems: { target: string; payer: string; document: string; wrongDocument?: string };
  /** The person named in the quote pays, without another question, unless the list has someone with that same name. */
  namedPays?: boolean;
  onCreated: () => void;
}

export const useCharge = ({ data, initialTarget, problems, namedPays = false, onCreated }: Options) => {
  const { provider } = useProvider();
  const [target, setTarget] = useState(initialTarget);
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [dueDate, setDueDate] = useState('');
  const [description, setDescription] = useState('');
  const [pickedClient, setPickedClient] = useState('');
  // The CRM client registered for a quote by an attempt that failed later, kept with the target it belongs to: the
  // next try uses it instead of registering the client again
  const [createdClient, setCreatedClient] = useState<{ target: string; id: string } | null>(null);
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  // How many times the form was sent with something missing: each one takes the person to the field (useFormFocus)
  const [attempts, setAttempts] = useState(0);
  const [result, setResult] = useState<ChargeResult | null>(null);
  // The CRM list read again after a try that changed it (a client registered, a document saved) and then failed:
  // without it the form keeps the list of the page load and asks again for a document that is already saved
  const [freshClients, setFreshClients] = useState<ClientRow[] | null>(null);
  // Two quick taps come before the button is drawn as disabled, and would register the client of a quote twice
  const sending = useRef(false);
  const clients = freshClients ?? data.clients;

  const [kind, targetId] = target.split(':');
  const booking = kind === 'booking' ? data.bookings.find(item => item.id === targetId) : undefined;
  const quote = kind === 'quote' ? data.quotes.find(item => item.id === targetId) : undefined;
  // A booking or a quote linked to a CRM client keeps that client: the function refuses any other one
  const linkedId = booking?.provider_client_id ?? quote?.provider_client_id ?? null;
  // An unlinked quote can register its own client in the CRM from the name and the phone it carries
  const newName = quote && !linkedId ? quote.client_name?.trim() || null : null;
  const nameTaken = data.clients.some(item => item.name.trim().toLowerCase() === newName?.toLowerCase());
  const suggested = namedPays && newName !== null && !nameTaken;
  const payerId = pickedClient || (suggested ? NEW_CLIENT : '');
  const chosenId = linkedId ?? payerId;
  const client = clients.find(item => item.id === chosenId) ?? null;
  const creating = chosenId === NEW_CLIENT;
  const needsDocument = creating || !client?.cpf_cnpj;
  // Only the client made for the quote now on screen can be reused: a late answer for another target never counts
  const createdClientId = createdClient?.target === target ? createdClient.id : null;

  const pick = (value: string) => {
    if (sending.current) return;
    setTarget(value);
    setPickedClient('');
    setCreatedClient(null);
    setCpfCnpj('');
    setProblem(null);
  };
  const pickPayer = (value: string) => {
    if (sending.current) return;
    setPickedClient(value);
    setProblem(null);
  };
  const writeDocument = (value: string) => {
    setCpfCnpj(value);
    if (problem?.field === 'cob-documento') setProblem(null);
  };
  const problemOf = (field: FieldId): string | null => (problem?.field === field ? problem.message : null);
  /** Puts the problem next to its field, where the person is taken, instead of leaving it in a line below the button. */
  const reject = (field: FieldId, message: string) => {
    setProblem({ field, message });
    setAttempts(count => count + 1);
  };

  /**
   * Reads the CRM list again after a failed try that registered `clientId` or saved its document. A client registered
   * for the quote becomes the picked one, and a document now on file is not asked for again. If the list cannot be
   * read, the form stays as it was (the document is asked again, and saving it again is harmless).
   */
  const refreshClients = async (clientId: string) => {
    let fresh: ClientRow[];
    try {
      fresh = await listClients(provider.id);
    } catch {
      return;
    }
    setFreshClients(fresh);
    const saved = fresh.find(item => item.id === clientId);
    if (!saved) return;
    if (!linkedId) setPickedClient(saved.id);
    if (saved.cpf_cnpj) setCpfCnpj('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    setError(null);
    setProblem(null);
    setResult(null);
    if (!targetId || (kind !== 'booking' && kind !== 'quote')) return reject('cob-alvo', problems.target);
    if (!chosenId) return reject('cob-cliente', problems.payer);
    if (needsDocument && !cpfCnpj.trim()) return reject('cob-documento', problems.document);
    sending.current = true;
    setBusy(true);
    // Whether this try wrote to the CRM: then a failure further on reads the client list again
    let changedClient: string | null = null;
    try {
      // The payer's name and document come from the CRM record: save the document there first
      let clientId = chosenId;
      if (creating && createdClientId) {
        clientId = createdClientId;
        if (cpfCnpj.trim()) {
          await saveClientDocument(createdClientId, cpfCnpj);
          changedClient = createdClientId;
        }
      } else if (creating) {
        const created = await saveClient({
          providerId: provider.id,
          name: quote?.client_name ?? '',
          phone: formatPhoneBR(quote?.client_phone),
          cpfCnpj,
        });
        clientId = created.id;
        changedClient = created.id;
        setCreatedClient({ target, id: created.id });
      } else if (cpfCnpj.trim()) {
        await saveClientDocument(chosenId, cpfCnpj);
        changedClient = chosenId;
      }
      setResult(
        await createCharge({
          target: { kind, id: targetId },
          method,
          dueDate,
          description,
          providerClientId: linkedId ? undefined : clientId,
        }),
      );
      setCpfCnpj('');
      setFreshClients(null);
      onCreated();
    } catch (err) {
      // A document that is not one is refused before anything is saved, and belongs to its field; anything else goes
      // below the form
      if (err instanceof AppError && err.code === 'cpf_cnpj_required') reject('cob-documento', problems.wrongDocument ?? errorMessage(err));
      else setError(err);
      if (changedClient) await refreshClients(changedClient);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return {
    target, pick,
    method, setMethod, dueDate, setDueDate, description, setDescription,
    clients, client, linkedId, newName, suggested, payerId, pickPayer, chosenId, needsDocument, cpfCnpj, writeDocument,
    problemOf, attempts, busy, error, submit, result,
  };
};
