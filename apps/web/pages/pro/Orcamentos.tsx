import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, MessageCircle, Plus, Printer, Trash2 } from 'lucide-react';
import { simples } from '../../copy/trabalho/simples';
import { AppError } from '../../lib/errors';
import { currencySymbol, formatCents } from '../../lib/money';
import { formatPhoneBR } from '../../lib/phone';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { clearDraft, readDraft, writeDraft } from '../../lib/useDraft';
import { useJourney } from '../../lib/useJourney';
import { useOpenForm } from '../../lib/useOpenForm';
import { openExternalLink } from '../../platform/external';
import { quoteSuggestionNotes, suggestionDrafts, trackSuggestion, withIntro, type QuoteSuggestion } from '../../services/aiAssist';
import { listClients, type ClientRow } from '../../services/proClients';
import { centsToInput, parseReaisToCents } from '../../services/proFormat';
import {
  ITEM_DESCRIPTION_MAX,
  deleteQuote,
  effectiveQuoteStatus,
  listQuotes,
  parseQuantity,
  quoteShareUrl,
  quoteTotalCents,
  markQuoteCompleted,
  quoteWhatsAppUrl,
  saveQuote,
  setQuoteStatus,
  type QuoteItem,
  type QuoteRow,
} from '../../services/quotes';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import ProPage from '../../components/pro/ProPage';
import { useProvider } from '../../components/pro/proContext';
import MoreOptions from '../../components/pro/MoreOptions';
import QuoteAssist from '../../components/pro/QuoteAssist';
import { NfseLink, NfseNote } from '../../components/pro/Nfse';
import QuoteDocument from '../../components/pro/QuoteDocument';
import { QUOTE_STATUS_LABELS, QUOTE_STATUS_STYLES } from '../../components/pro/labels';
import { Badge, Card, ConfirmButton, CopyButton, EmptyState, Field, SectionTitle } from '../../components/pro/ui';
import { inputClass, linkClass, primaryButton, secondaryButton } from '../../components/pro/styles';
import Button from '../../components/ui/Button';
import LinkButton from '../../components/ui/LinkButton';
import { cardClassRoomy, simpleButton, simpleInput, simpleSecondaryButton } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';

const t = simples.orcamento;

interface ItemDraft {
  key: number;
  description: string;
  quantity: string;
  price: string;
}

let nextKey = 1;
const newItem = (): ItemDraft => ({ key: nextKey++, description: '', quantity: '1', price: '' });

const itemsOf = (quote: QuoteRow | null): ItemDraft[] =>
  quote && quote.items.length > 0
    ? quote.items.map(item => ({
        key: nextKey++,
        description: item.description,
        quantity: String(item.quantity).replace('.', ','),
        price: centsToInput(item.unit_price_cents),
      }))
    : [newItem()];

/** The address of an empty quote: /pro/orcamentos#novo. A quote opens by its id. */
const NEW = 'novo';

/** A new quote as it was typed, for who leaves the screen before saving it (lib/useDraft.ts). */
const QUOTE_DRAFT = 'orcamento';
interface QuoteTyped {
  title: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  items: ItemDraft[];
  short: boolean;
  validUntil: string;
  notes: string;
}

/** Items typed as text → items for the server; null fields are reported to the user, never guessed. */
const parseItems = (drafts: ItemDraft[]): QuoteItem[] =>
  drafts.map((draft, index) => {
    const quantity = parseQuantity(draft.quantity);
    const price = parseReaisToCents(draft.price);
    if (!draft.description.trim()) throw new AppError('invalid_input', { message: `Item ${index + 1}: informe a descrição.` });
    if (quantity === null) {
      throw new AppError('invalid_input', { message: `Item ${index + 1}: a quantidade precisa ser maior que zero, só com números e até 3 casas decimais (por exemplo 2 ou 1,5).` });
    }
    if (price === null) throw new AppError('invalid_input', { message: `Item ${index + 1}: informe o preço unitário em reais, por exemplo 80,00.` });
    return { description: draft.description.trim(), quantity, unit_price_cents: price };
  });

const previewTotal = (drafts: ItemDraft[]): number =>
  quoteTotalCents(
    drafts.flatMap(draft => {
      const quantity = parseQuantity(draft.quantity);
      const price = parseReaisToCents(draft.price);
      return quantity !== null && price !== null ? [{ description: draft.description, quantity, unit_price_cents: price }] : [];
    }),
  );

// ---- Share block --------------------------------------------------------------------

const SharePanel: React.FC<{ quote: QuoteRow }> = ({ quote }) => {
  const url = quoteShareUrl(quote.public_token);
  if (quote.status === 'draft') {
    return <p className="text-sm text-gray-600">O link para o cliente só passa a valer depois que você enviar o orçamento.</p>;
  }
  return (
    <div className="space-y-3">
      <Field id="orc-link" label="Link do orçamento" hint="Quem tem o link vê o orçamento e pode aceitar ou recusar. Não precisa de login.">
        <input id="orc-link" className={inputClass} readOnly value={url} onFocus={e => e.currentTarget.select()} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <CopyButton text={url} label="Copiar link" />
        <a href={quoteWhatsAppUrl(quote)} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
          <MessageCircle size={16} aria-hidden="true" /> Enviar por WhatsApp
        </a>
        <a href={url} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
          <ExternalLink size={16} aria-hidden="true" /> Ver como o cliente vê
        </a>
      </div>
      <p className="text-xs text-gray-500">O WhatsApp abre com a mensagem pronta; nada é enviado até você tocar em enviar lá.</p>
    </div>
  );
};

const schedulingMessage = (quote: QuoteRow): string =>
  `Olá${quote.client_name ? `, ${quote.client_name}` : ''}! Podemos combinar o horário para o serviço do orçamento "${quote.title}"? Quais dias e horários funcionam para você?`;

const QuoteScheduling: React.FC<{ quote: QuoteRow; clientId: string }> = ({ quote, clientId }) => {
  const [message, setMessage] = useState(schedulingMessage(quote));
  return (
    <Card as="section">
      <SectionTitle id="orc-agendar">Combinar o atendimento</SectionTitle>
      <div className="space-y-3">
        <Field id="orc-agendar-mensagem" label="Mensagem para combinar o horário" hint="Revise o texto antes de enviar pelo WhatsApp.">
          <textarea
            id="orc-agendar-mensagem"
            className={inputClass}
            rows={3}
            maxLength={1000}
            value={message}
            onChange={event => setMessage(event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap gap-3">
          {message.trim() && (
            <a href={quoteWhatsAppUrl(quote, message)} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
              <MessageCircle size={16} aria-hidden="true" /> Abrir mensagem no WhatsApp
            </a>
          )}
          <Link to={`/pro/agenda?cliente=${encodeURIComponent(clientId)}`} className={secondaryButton}>Abrir agenda com este cliente</Link>
        </div>
      </div>
    </Card>
  );
};

// ---- Editor -------------------------------------------------------------------------

const Editor: React.FC<{
  providerId: string;
  providerName: string;
  clients: ClientRow[];
  initial: QuoteRow | null;
  defaultClient: string;
  today: string;
  onChanged: () => void;
  onClose: () => void;
  /** The short mode of plan QT-10 (ui_journeys.trabalho): name, what and how much. */
  simple: boolean;
  /** Forgets what was typed before and starts again. */
  onRestart: () => void;
}> = ({ providerId, providerName, clients, initial, defaultClient, today, onChanged, onClose, simple, onRestart }) => {
  const preset = !initial ? clients.find(client => client.id === defaultClient) : undefined;
  // What was typed before leaving goes on, unless this quote is for another client
  const [kept] = useState(() => {
    const typed = simple && !initial ? readDraft<QuoteTyped>(QUOTE_DRAFT) : null;
    return typed && (!preset || typed.clientId === preset.id) ? typed : null;
  });
  const [saved, setSaved] = useState<QuoteRow | null>(initial);
  const [title, setTitle] = useState(initial?.title ?? kept?.title ?? '');
  const [clientId, setClientId] = useState(initial?.provider_client_id ?? preset?.id ?? kept?.clientId ?? '');
  const [clientName, setClientName] = useState(initial?.client_name ?? kept?.clientName ?? preset?.name ?? '');
  const [clientPhone, setClientPhone] = useState(kept?.clientPhone ?? formatPhoneBR(initial?.client_phone ?? preset?.phone));
  const [items, setItems] = useState<ItemDraft[]>(() => kept?.items.map(item => ({ ...item, key: nextKey++ })) ?? itemsOf(initial));
  // One item that is the service itself: the short mode asks only its price
  const [short, setShort] = useState(kept?.short ?? (simple && (!initial || (initial.items.length === 1 && initial.items[0].quantity === 1 && initial.items[0].description === initial.title))));
  const [validUntil, setValidUntil] = useState(initial?.valid_until ?? kept?.validUntil ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? kept?.notes ?? '');
  const typed = title || clientName !== (preset?.name ?? '') || notes || items.some(item => item.description || item.price);
  useEffect(() => {
    if (!simple || saved) return;
    if (typed) writeDraft<QuoteTyped>(QUOTE_DRAFT, { title, clientId, clientName, clientPhone, items, short, validUntil, notes });
  }, [simple, saved, typed, title, clientId, clientName, clientPhone, items, short, validUntil, notes]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<unknown>(null);
  const appliedSuggestion = useRef<string | undefined>(undefined);
  const editedSuggestion = () => {
    void trackSuggestion(appliedSuggestion.current, 'edited');
    appliedSuggestion.current = undefined;
  };

  const shown = (quote: QuoteRow) => effectiveQuoteStatus(quote, today);
  const locked = saved !== null && saved.status !== 'draft' && saved.status !== 'sent';
  const knownClient = clients.find(client => client.id === saved?.provider_client_id);
  const ownClient = knownClient?.origin === 'own' ? knownClient : undefined;

  const pickClient = (id: string) => {
    setClientId(id);
    const client = clients.find(item => item.id === id);
    if (client) {
      setClientName(client.name);
      setClientPhone(formatPhoneBR(client.phone));
    }
  };

  const setItem = (key: number, patch: Partial<ItemDraft>) => {
    editedSuggestion();
    setItems(current => current.map(item => (item.key === key ? { ...item, ...patch } : item)));
  };

  // The AI draft only fills the form: blank placeholder items give way, what was typed stays, nothing is saved
  const applySuggestion = (suggestion: QuoteSuggestion) => {
    const drafts = suggestionDrafts(suggestion).map(draft => ({ key: nextKey++, ...draft }));
    setItems(current => [...current.filter(item => item.description.trim() || item.price.trim()), ...drafts]);
    setShort(false);
    setNotes(current => withIntro(current, quoteSuggestionNotes(suggestion)));
    appliedSuggestion.current = suggestion.suggestion_id;
  };

  const split = () => {
    setItems(current => [...current.map((item, index) => (index === 0 ? { ...item, description: title } : item)), newItem()]);
    setShort(false);
  };

  /** What goes to the server; in the short mode the messages speak of its own two fields. */
  const itemsToSave = (): QuoteItem[] => {
    if (!short) return parseItems(items);
    if (title.trim().length < 2) throw new AppError('invalid_input', { message: t.faltaOQue });
    const price = parseReaisToCents(items[0]?.price ?? '');
    if (price === null) throw new AppError('invalid_input', { message: t.faltaQuanto });
    return [{ description: title.trim(), quantity: 1, unit_price_cents: price }];
  };

  const persist = async (send: boolean): Promise<QuoteRow | null> => {
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      let quote = await saveQuote({
        id: saved?.id,
        providerId,
        providerClientId: clientId || null,
        clientName,
        clientPhone,
        title,
        items: itemsToSave(),
        validUntil,
        notes,
      });
      // The draft exists now: remember it before trying to send, so a failed send and a new click update it instead of inserting another
      setSaved(quote);
      if (simple && !saved) clearDraft(QUOTE_DRAFT);
      onChanged();
      if (send && quote.status === 'draft') {
        quote = await setQuoteStatus(quote.id, 'sent');
        setSaved(quote);
      }
      setMessage(simple ? (send ? t.pronto : quote.status === 'sent' ? 'Orçamento salvo.' : t.salvo) : send ? 'Orçamento enviado. Compartilhe o link com o cliente.' : 'Orçamento salvo.');
      onChanged();
      return quote;
    } catch (err) {
      setError(err);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const backToDraft = async () => {
    if (!saved) return;
    setBusy(true);
    setError(null);
    try {
      setSaved(await setQuoteStatus(saved.id, 'draft'));
      setMessage('O orçamento voltou para rascunho e o link deixou de valer.');
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!saved) return;
    try {
      await deleteQuote(saved.id);
      onChanged();
      onClose();
    } catch (err) {
      setError(err);
    }
  };

  // The fields, laid out in two ways below: everything at once, or the short mode of plan QT-10
  const clientSelect = (
    <Field id="orc-cliente" label="Cliente cadastrado">
      <select id="orc-cliente" className={inputClass} value={clientId} onChange={e => pickClient(e.target.value)}>
        <option value="">Outro (digitar)</option>
        {clients.map(client => (
          <option key={client.id} value={client.id}>
            {client.name}
          </option>
        ))}
      </select>
    </Field>
  );
  const phoneField = (
    <Field id="orc-telefone" label="Celular do cliente (opcional)">
      <input id="orc-telefone" className={inputClass} type="tel" value={clientPhone} onChange={e => setClientPhone(e.target.value)} />
    </Field>
  );
  const itemFields = (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-gray-700 mb-1">Itens</legend>
      {items.map((item, index) => (
        <div key={item.key} className="grid grid-cols-6 gap-2 items-end border border-gray-100 rounded-xl p-3">
          <Field id={`orc-item-${item.key}-desc`} label={`Item ${index + 1}: descrição`} className="col-span-6">
            <input id={`orc-item-${item.key}-desc`} className={inputClass} maxLength={ITEM_DESCRIPTION_MAX} value={item.description} onChange={e => setItem(item.key, { description: e.target.value })} />
          </Field>
          <Field id={`orc-item-${item.key}-qtd`} label={`Item ${index + 1}: quantidade`} className="col-span-2">
            <input id={`orc-item-${item.key}-qtd`} className={inputClass} inputMode="decimal" value={item.quantity} onChange={e => setItem(item.key, { quantity: e.target.value })} />
          </Field>
          <Field id={`orc-item-${item.key}-preco`} label={`Item ${index + 1}: preço unitário (R$)`} className="col-span-3">
            <input id={`orc-item-${item.key}-preco`} className={inputClass} inputMode="decimal" placeholder="80,00" value={item.price} onChange={e => setItem(item.key, { price: e.target.value })} />
          </Field>
          <button
            type="button"
            className="col-span-1 inline-flex items-center justify-center rounded-xl border border-gray-200 py-2.5 text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            onClick={() => setItems(current => current.filter(other => other.key !== item.key))}
            disabled={items.length === 1}
            aria-label={`Remover item ${index + 1}`}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" className={secondaryButton} onClick={() => setItems(current => [...current, newItem()])}>
        <Plus size={16} aria-hidden="true" /> Adicionar item
      </button>
      <p className="text-sm text-gray-700" aria-live="polite">
        Total estimado: <strong>{formatCents(previewTotal(items))}</strong>. O valor final aparece depois de salvar.
      </p>
    </fieldset>
  );
  const validityField = (
    <Field id="orc-validade" label="Válido até (opcional)">
      <input id="orc-validade" type="date" min={today} className={inputClass} value={validUntil} onChange={e => setValidUntil(e.target.value)} />
    </Field>
  );
  const notesField = (
    <Field id="orc-notas" label="Observações (opcional)" hint="Prazo, forma de pagamento, o que não está incluso.">
      <textarea id="orc-notas" className={inputClass} rows={3} maxLength={4000} value={notes} onChange={e => { editedSuggestion(); setNotes(e.target.value); }} />
    </Field>
  );
  const sharing = saved && (
    <Card as="section">
      <SectionTitle id="orc-compartilhar">Compartilhar</SectionTitle>
      <SharePanel quote={saved} />
      {saved.status === 'accepted' && (
        <div className="mt-3 space-y-1">
          {!simple && (
            <p className="text-sm">
              O cliente aceitou. <Link to={`/pro/cobrancas?orcamento=${saved.id}`} className={linkClass}>Cobrar este orçamento</Link>
            </p>
          )}
          <p>
            <NfseLink />
          </p>
          <NfseNote />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 mt-4">
        {saved.status === 'sent' && (
          <ConfirmButton
            label="Voltar para rascunho"
            question="O link deixa de valer. Voltar para rascunho?"
            confirmLabel="Sim, voltar"
            onConfirm={backToDraft}
            disabled={busy}
          />
        )}
        {saved.status === 'draft' && (
          <ConfirmButton label="Excluir rascunho" question="Excluir este rascunho?" confirmLabel="Sim, excluir" onConfirm={remove} />
        )}
      </div>
    </Card>
  );
  const printing = saved && (
    <section aria-labelledby="orc-imprimir" className="space-y-3">
      <SectionTitle
        id="orc-imprimir"
        action={
          <button type="button" className={secondaryButton} onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Imprimir ou salvar em PDF
          </button>
        }
      >
        Versão para imprimir
      </SectionTitle>
      <QuoteDocument quote={saved} providerName={providerName} />
    </section>
  );

  if (simple && !locked) {
    const send = async () => {
      const quote = await persist(true);
      // Within the seconds the browser still counts as this tap; when it refuses, the button below opens it
      if (quote) openExternalLink(quoteWhatsAppUrl(quote));
    };
    const price = items[0]?.price ?? '';
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <form onSubmit={e => { e.preventDefault(); void send(); }} onChange={() => setMessage('')} className={`${cardClassRoomy} space-y-5 ${simpleScope}`} noValidate aria-label="Dados do orçamento">
          <SectionTitle id="orc-editor">{saved ? 'Orçamento' : 'Novo orçamento'}</SectionTitle>
          {kept && !saved && (
            <div className="text-base text-gray-700">
              <p>{t.guardado}</p>
              <LinkButton onClick={onRestart}>{t.doZero}</LinkButton>
            </div>
          )}
          <Field id="orc-nome" label={t.cliente}>
            <input id="orc-nome" className={simpleInput} autoComplete="off" value={clientName} onChange={e => setClientName(e.target.value)} />
          </Field>
          <Field id="orc-titulo" label={t.oQue}>
            <input id="orc-titulo" className={simpleInput} maxLength={200} placeholder={t.oQueExemplo} value={title} onChange={e => setTitle(e.target.value)} />
          </Field>
          {short ? (
            <Field id="orc-preco" label={t.quanto(currencySymbol())}>
              <input id="orc-preco" className={simpleInput} inputMode="decimal" placeholder="180,00" value={price} onChange={e => items[0] && setItem(items[0].key, { price: e.target.value })} />
            </Field>
          ) : itemFields}
          <MoreOptions>
            {clients.length > 0 && clientSelect}
            {phoneField}
            <QuoteAssist providerId={providerId} onApply={applySuggestion} />
            {short && <Button variant="secondary" onClick={split}>{t.separar}</Button>}
            {validityField}
            {notesField}
          </MoreOptions>
          <ErrorAlert error={error} />
          {message && <p role="status" className="text-base text-green-700">{message}</p>}
          {/* Any change clears the message, so the link never carries an old price */}
          {saved && message === t.pronto ? (
            <a href={quoteWhatsAppUrl(saved)} target="_blank" rel="noopener noreferrer" className={simpleButton}>
              <MessageCircle size={18} aria-hidden="true" /> {t.abrir}
            </a>
          ) : (
            <Button type="submit" variant="simple" disabled={busy}>{busy ? t.enviando : t.enviar}</Button>
          )}
          <div className="flex flex-wrap gap-x-6">
            <LinkButton disabled={busy} onClick={() => void persist(false)}>{saved?.status === 'sent' ? 'Salvar alterações' : t.salvar}</LinkButton>
            <LinkButton onClick={onClose}>{t.voltar}</LinkButton>
          </div>
        </form>
        {saved && (
          <MoreOptions label={t.outras}>
            {sharing}
            {printing}
          </MoreOptions>
        )}
      </div>
    );
  }

  // Answered: what it was, what comes next, and the rest closed
  if (simple && saved) {
    const accepted = saved.status === 'accepted';
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <section aria-labelledby="orc-editor" className={`${cardClassRoomy} space-y-5 ${simpleScope}`}>
          <div className="space-y-1">
            <Badge className={QUOTE_STATUS_STYLES[saved.status]}>{QUOTE_STATUS_LABELS[saved.status]}</Badge>
            <SectionTitle id="orc-editor">{saved.title}</SectionTitle>
            <p className="text-base text-gray-700">{saved.client_name ?? 'Sem cliente'} · {formatCents(saved.total_cents)}</p>
          </div>
          {accepted ? (
            <>
              <Link to={`/pro/cobrancas?orcamento=${saved.id}`} className={simpleButton}>{t.cobrar}</Link>
              {!saved.completed_at && (
                <a href={quoteWhatsAppUrl(saved, schedulingMessage(saved))} target="_blank" rel="noopener noreferrer" className={simpleSecondaryButton}>
                  <MessageCircle size={18} aria-hidden="true" /> {t.combinar}
                </a>
              )}
            </>
          ) : (
            <>
              <p className="text-base text-gray-700">{t.naoMuda}</p>
              <Link to={`/pro/orcamentos${knownClient ? `?cliente=${knownClient.id}` : ''}#${NEW}`} className={simpleButton}>{t.outro}</Link>
            </>
          )}
          <div className="flex flex-wrap gap-x-6">
            {accepted && !saved.completed_at && ownClient && (
              <Link to={`/pro/agenda?cliente=${ownClient.id}`} className={`${linkClass} inline-flex min-h-11 items-center text-base`}>{t.marcar}</Link>
            )}
            <LinkButton onClick={onClose}>{t.voltar}</LinkButton>
          </div>
        </section>
        <MoreOptions label={accepted ? t.outrasAceito : t.outrasFechado}>
          {sharing}
          {printing}
        </MoreOptions>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Card as="section">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <SectionTitle id="orc-editor">{saved ? 'Orçamento' : 'Novo orçamento'}</SectionTitle>
          {saved && <Badge className={QUOTE_STATUS_STYLES[shown(saved)]}>{QUOTE_STATUS_LABELS[shown(saved)]}</Badge>}
        </div>
        {locked ? (
          <p className="text-sm text-gray-600 mb-3">Este orçamento já foi respondido ou venceu e não pode mais ser alterado.</p>
        ) : (
          <form onSubmit={e => { e.preventDefault(); void persist(false); }} className="space-y-4" noValidate aria-label="Dados do orçamento">
            <Field id="orc-titulo" label="Título">
              <input id="orc-titulo" className={inputClass} placeholder="Ex.: Pintura da sala" value={title} onChange={e => setTitle(e.target.value)} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {clientSelect}
              <Field id="orc-nome" label="Nome do cliente">
                <input id="orc-nome" className={inputClass} value={clientName} onChange={e => setClientName(e.target.value)} />
              </Field>
              {phoneField}
            </div>

            <QuoteAssist providerId={providerId} onApply={applySuggestion} />

            {itemFields}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {validityField}
            </div>
            {notesField}
            {saved?.status === 'sent' && (
              <p className="text-xs text-gray-500">Este orçamento já foi enviado: ao salvar, o cliente passa a ver a versão nova pelo mesmo link.</p>
            )}
            <ErrorAlert error={error} />
            {message && <p role="status" className="text-sm text-green-700">{message}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" className={saved?.status === 'sent' ? primaryButton : secondaryButton} disabled={busy}>
                {busy ? 'Salvando…' : saved ? 'Salvar alterações' : 'Salvar rascunho'}
              </button>
              {(!saved || saved.status === 'draft') && (
                <button type="button" className={primaryButton} disabled={busy} onClick={() => void persist(true)}>
                  Salvar e enviar ao cliente
                </button>
              )}
              <button type="button" className={secondaryButton} onClick={onClose}>
                Voltar à lista
              </button>
            </div>
          </form>
        )}
        {locked && (
          <div className="space-y-2">
            <ErrorAlert error={error} />
            <button type="button" className={secondaryButton} onClick={onClose}>
              Voltar à lista
            </button>
          </div>
        )}
      </Card>

      {saved && (
        <>
          {sharing}
          {saved.status === 'accepted' && !saved.completed_at && ownClient && (
            <QuoteScheduling quote={saved} clientId={ownClient.id} />
          )}
          {printing}
        </>
      )}
    </div>
  );
};

// ---- List ---------------------------------------------------------------------------

const Quotes: React.FC = () => {
  const { provider } = useProvider();
  const journey = useJourney('trabalho');
  const [params] = useSearchParams();
  const data = useAsync(async () => ({ quotes: await listQuotes(provider.id), clients: await listClients(provider.id), today: todayInSaoPaulo() }), provider.id);
  const presetClient = params.get('cliente') ?? '';
  const form = useOpenForm();
  const [round, setRound] = useState(0);

  if (data.loading && !data.data) return <PageStatus />;
  const open = data.data?.quotes.find(item => item.id === form.open) ?? null;

  if (data.data && (open || form.open === NEW || (presetClient && !form.open))) {
    return (
      <Editor
        key={`${open?.id}:${round}`}
        providerId={provider.id}
        providerName={provider.display_name}
        clients={data.data.clients}
        initial={open}
        defaultClient={presetClient}
        today={data.data.today}
        onChanged={data.reload}
        onClose={form.close}
        simple={journey.isNew}
        onRestart={() => { clearDraft(QUOTE_DRAFT); setRound(count => count + 1); }}
      />
    );
  }

  return (
    <div className={`space-y-5 ${journey.isNew ? `mx-auto max-w-xl ${simpleScope}` : ''}`}>
      <ErrorAlert error={data.error} withAction onRetry={data.reload} />
      <button type="button" className={primaryButton} onClick={() => form.show(NEW)}>
        <Plus size={16} aria-hidden="true" /> Novo orçamento
      </button>
      {data.data && data.data.quotes.length === 0 && (
        <EmptyState>
          Você ainda não fez orçamentos. Monte um com os itens e preços, envie o link ao cliente e acompanhe se ele aceitou.
        </EmptyState>
      )}
      <ul className="space-y-3">
        {(data.data?.quotes ?? []).map(quote => (
          <Card as="li" key={quote.id}>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h2 className="font-bold text-gray-900 break-words min-w-0">{quote.title}</h2>
              <Badge className={QUOTE_STATUS_STYLES[effectiveQuoteStatus(quote, data.data?.today ?? '')]}>
                {QUOTE_STATUS_LABELS[effectiveQuoteStatus(quote, data.data?.today ?? '')]}
              </Badge>
            </div>
            <p className="text-sm text-gray-700">
              {quote.client_name ?? 'Sem cliente'} · {formatCents(quote.total_cents)}
              {quote.valid_until ? ` · válido até ${formatDateBR(quote.valid_until)}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <button type="button" className={secondaryButton} onClick={() => form.show(quote.id)} aria-label={`Abrir ${quote.title}`}>
                Abrir
              </button>
              {effectiveQuoteStatus(quote, data.data?.today ?? '') === 'sent' && (
                <a
                  href={quoteWhatsAppUrl(quote)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={secondaryButton}
                  aria-label={`Enviar por WhatsApp: ${quote.title}`}
                >
                  <MessageCircle size={16} aria-hidden="true" /> Enviar por WhatsApp
                </a>
              )}
              {quote.status === 'accepted' && <CompletedToggle quote={quote} onChanged={data.reload} />}
            </div>
          </Card>
        ))}
      </ul>
    </div>
  );
};

/** The provider says the job of an accepted quote was done; the date feeds the owner's metrics and the provider's own record. */
const CompletedToggle: React.FC<{ quote: QuoteRow; onChanged: () => void }> = ({ quote, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const done = Boolean(quote.completed_at);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await markQuoteCompleted(quote.id, !done);
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {done && quote.completed_at && <span className="text-sm text-green-700">Serviço concluído em {formatDateBR(quote.completed_at)}</span>}
      <button type="button" className={secondaryButton} disabled={busy} onClick={toggle} aria-label={`${done ? 'Desfazer conclusão' : 'Marcar como concluído'}: ${quote.title}`}>
        {done ? 'Desfazer conclusão' : 'Marcar como concluído'}
      </button>
      <ErrorAlert error={error} />
    </>
  );
};

const Orcamentos: React.FC = () => (
  <ProPage title="Orçamentos">
    <Quotes />
  </ProPage>
);

export default Orcamentos;
