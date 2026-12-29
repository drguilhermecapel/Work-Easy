import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ExternalLink, MessageCircle, Plus, Printer, Trash2 } from 'lucide-react';
import { simples } from '../../copy/trabalho/simples';
import { AppError } from '../../lib/errors';
import { currencySymbol, formatCents } from '../../lib/money';
import { newId } from '../../lib/newId';
import { formatPhoneBR } from '../../lib/phone';
import { nameWords, samePerson } from '../../lib/samePerson';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { clearDraft, draftKeys, readDraft, writeDraft } from '../../lib/useDraft';
import { useJourney } from '../../lib/useJourney';
import { useOpenForm } from '../../lib/useOpenForm';
import { openExternalLink } from '../../platform/external';
import { quoteSuggestionNotes, suggestionDrafts, trackSuggestion, withIntro, type QuoteSuggestion } from '../../services/aiAssist';
import { listClients, type ClientRow } from '../../services/proClients';
import { centsToInput, parseReaisToCents } from '../../services/proFormat';
import { QUOTE_DRAFT, forget, latest, onTheirWay, settle, type ItemDraft, type QuoteClient, type QuoteTyped } from '../../services/quoteDrafts';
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
  saveAndSendQuote,
  setQuoteStatus,
  type QuoteItem,
  type QuoteOutcome,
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

/** A new quote opens at /pro/orcamentos#novo-<id>, with the id it will be saved under; a saved one, by its id. */
const NEW = 'novo';

/** Who each id was given to in this page: an address from before, or of who used this phone with another account, gets a new one. */
const given = new Map<string, string>();

const typedOf = (quote: QuoteRow | null, preset: ClientRow | undefined, simple: boolean): QuoteTyped => {
  const client = quote
    ? { id: quote.provider_client_id ?? '', name: quote.client_name ?? '', phone: formatPhoneBR(quote.client_phone), settled: true }
    : preset ? { id: preset.id, name: preset.name, phone: formatPhoneBR(preset.phone) } : null;
  return {
    title: quote?.title ?? '',
    client,
    clientName: client?.name ?? '',
    clientPhone: null,
    items: itemsOf(quote),
    short: simple && (!quote || (quote.items.length === 1 && quote.items[0].quantity === 1 && quote.items[0].description === quote.title)),
    validUntil: quote?.valid_until ?? '',
    notes: quote?.notes ?? '',
  };
};

/**
 * The link and the phone of a client go with the name: under another one they stay out, or the quote of one client
 * would go to the WhatsApp of another. The same first name with the rest of the name ("João Silva", "Dona Maria Lima"
 * for "Maria", and not "Ana Maria") is the same person; in a saved quote, so is a name made shorter or corrected, and
 * not another surname (lib/samePerson.ts). The name typed back brings them back. The rule goes with the client: a quote
 * tried and opened again still speaks of the same person.
 */
const clientOf = ({ client, clientName }: QuoteTyped): QuoteClient | null => {
  if (!client?.name) return client;
  const [typed, own] = [nameWords(clientName), nameWords(client.name)];
  const same = client.settled ? samePerson(clientName, client.name) : typed[0] === own[0] && own.every(word => typed.includes(word));
  return same ? client : null;
};
/** The number typed by hand was for somebody else, and not for the client of the card with a slip in the name. */
const forAnother = (typed: QuoteTyped): boolean => !clientOf(typed) && !samePerson(typed.clientName, typed.client?.name ?? '');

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

const isAnswered = (quote: QuoteRow | null): boolean => quote !== null && quote.status !== 'draft' && quote.status !== 'sent';

const Editor: React.FC<{
  id: string;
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
}> = ({ id, providerId, providerName, clients, initial, defaultClient, today, onChanged, onClose, simple, onRestart }) => {
  // What was typed before leaving goes on: a draft, or what is still on its way
  const [{ first, preset, mine, kept }] = useState(() => {
    const sent = onTheirWay.get(id);
    const mine = isAnswered(initial) || sent?.providerId !== providerId ? undefined : sent;
    const kept = isAnswered(initial) ? null : ((simple && readDraft<QuoteTyped>(QUOTE_DRAFT + id)) || mine?.values) ?? null;
    // Written before the quote was saved: the client the server has is settled from here on
    const settled = Boolean(kept?.client?.id && kept.client.id === initial?.provider_client_id);
    return {
      first: initial,
      preset: initial ? undefined : clients.find(client => client.id === defaultClient),
      mine,
      kept: kept?.client && settled ? { ...kept, client: { ...kept.client, settled } } : kept,
    };
  });
  const [saved, setSaved] = useState<QuoteRow | null>(first);
  const [values, setValues] = useState<QuoteTyped>(() =>
    kept ? { ...kept, items: kept.items.map(item => ({ ...item, key: nextKey++ })) } : typedOf(first, preset, simple));
  // The client already has it: what is saved goes to them as well, also when only half of it arrived the last time
  const [theirs, setTheirs] = useState(Boolean(mine?.theirs) || first?.status === 'sent');
  const { title, clientName, items, short, validUntil, notes } = values;
  const client = clientOf(values);
  // A number brought back that was typed for somebody else does not go with the name of the client of the card
  const [others, setOthers] = useState(kept?.clientPhone && forAnother(kept) ? kept.clientPhone : null);
  const clientPhone = (client && values.clientPhone === others ? null : values.clientPhone) ?? client?.phone ?? '';
  /** Whose number stayed out with a change of name, while no other was written. */
  const phoneOf = !client && !clientPhone && values.clientPhone !== '' && clientName.trim() && values.client?.phone ? values.client.name : null;
  const [unfolded] = useState(Boolean((kept && ((!preset && (client?.id || clientPhone)) || notes || validUntil)) || (validUntil && validUntil < today)));
  const [busy, setBusy] = useState(mine !== undefined && !mine.failed);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<unknown>(null);
  /** Any change clears the message, so the link beside it never carries an old price. */
  const update = (change: Partial<QuoteTyped> | ((current: QuoteTyped) => Partial<QuoteTyped>)) => {
    setMessage('');
    setValues(current => ({ ...current, ...(typeof change === 'function' ? change(current) : change) }));
  };
  const typed = Boolean(title || notes || validUntil || values.clientPhone || clientName !== (preset?.name ?? '') || items.some(item => item.description || item.price));
  useEffect(() => {
    if (!simple || saved) return;
    if (typed) writeDraft(QUOTE_DRAFT + id, values);
    else clearDraft(QUOTE_DRAFT + id);
  }, [simple, saved, typed, values, id]);
  const appliedSuggestion = useRef<string | undefined>(undefined);
  const editedSuggestion = () => {
    void trackSuggestion(appliedSuggestion.current, 'edited');
    appliedSuggestion.current = undefined;
  };

  const shown = (quote: QuoteRow) => effectiveQuoteStatus(quote, today);
  const locked = isAnswered(saved);
  const knownClient = clients.find(client => client.id === saved?.provider_client_id);
  const ownClient = knownClient?.origin === 'own' ? knownClient : undefined;

  const typePhone = (clientPhone: string) => {
    setOthers(null);
    update({ clientPhone });
  };

  const pickClient = (clientId: string) => {
    const { client, clientName } = typedOf(null, clients.find(item => item.id === clientId), simple);
    update({ client: client && { ...client, settled: saved !== null }, clientName, clientPhone: null });
  };

  const setItem = (key: number, patch: Partial<ItemDraft>) => {
    editedSuggestion();
    update(current => ({ items: current.items.map(item => (item.key === key ? { ...item, ...patch } : item)) }));
  };

  /** In the short mode the item has the name of the service. */
  const named = ({ title, items, short }: QuoteTyped) => (short ? items.map(item => ({ ...item, description: title })) : items);

  // The AI draft only fills the form: blank placeholder items give way, what was typed stays, nothing is saved
  const applySuggestion = (suggestion: QuoteSuggestion) => {
    const drafts = suggestionDrafts(suggestion).map(draft => ({ key: nextKey++, ...draft }));
    update(current => ({
      items: [...named(current).filter(item => item.price.trim() || (!current.short && item.description.trim())), ...drafts],
      short: false,
      notes: withIntro(current.notes, quoteSuggestionNotes(suggestion)),
    }));
    appliedSuggestion.current = suggestion.suggestion_id;
  };

  const split = () => update(current => ({ items: [...named(current), newItem()], short: false }));

  /** What goes to the server; in the short mode the messages speak of its own two fields. */
  const itemsToSave = (): QuoteItem[] => {
    if (!simple || !short) return parseItems(items);
    if (title.trim().length < 2) throw new AppError('invalid_input', { message: t.faltaOQue });
    const price = parseReaisToCents(items[0]?.price ?? '');
    if (price === null) throw new AppError('invalid_input', { message: t.faltaQuanto });
    return [{ description: title.trim(), quantity: 1, unit_price_cents: price }];
  };

  const show = ({ quote, error: failed }: QuoteOutcome, send: boolean) => {
    setBusy(false);
    if (quote) {
      setSaved(quote);
      setValues(current => (current.clientName.trim() === (quote.client_name ?? '') ? { ...current, client: typedOf(quote, undefined, simple).client, clientPhone: null } : current));
    }
    if (quote?.status === 'sent') setTheirs(true);
    if (failed) setError(failed);
    else setMessage(simple ? (send ? t.pronto : quote?.status === 'sent' ? 'Orçamento salvo.' : t.salvo) : send ? 'Orçamento enviado. Compartilhe o link com o cliente.' : 'Orçamento salvo.');
  };
  const arrived = useEffectEvent(show);
  useEffect(() => {
    void mine?.answer.then(outcome => arrived(outcome, mine.send));
  }, [mine]);

  const persist = async (send: boolean): Promise<QuoteRow | null> => {
    setBusy(true);
    setError(null);
    setMessage('');
    let outcome: QuoteOutcome;
    try {
      const input = { id, exists: saved !== null, providerId, providerClientId: client?.id || null, clientName, clientPhone, title, items: itemsToSave(), validUntil, notes };
      if (validUntil && validUntil < today) throw new AppError('invalid_input', { message: t.vencido });
      // On the phone before it goes: a page closed now finds it again under the same id
      const tried = { ...values, tried: true };
      setValues(tried);
      if (simple && (!saved || readDraft(QUOTE_DRAFT + id))) writeDraft(QUOTE_DRAFT + id, tried);
      const answer = saveAndSendQuote(input, send || theirs).then(result => settle(id, result));
      onTheirWay.set(id, { providerId, values: tried, send, theirs, answer });
      outcome = await answer;
      onChanged();
    } catch (err) {
      outcome = { quote: null, error: err };
    }
    show(outcome, send);
    return outcome.error ? null : outcome.quote;
  };

  const backToDraft = async () => {
    if (!saved) return;
    setBusy(true);
    setError(null);
    try {
      const quote = await setQuoteStatus(saved.id, 'draft');
      latest.set(id, quote);
      const failed = onTheirWay.get(id);
      if (failed) failed.theirs = false;
      setSaved(quote);
      setTheirs(false);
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
      forget(id);
      onChanged();
      onClose();
    } catch (err) {
      setError(err);
    }
  };

  // The fields, laid out in two ways below: everything at once, or the short mode of plan QT-10
  const clientSelect = (
    <Field id="orc-cliente" label="Cliente cadastrado">
      <select id="orc-cliente" className={inputClass} value={client?.id ?? ''} onChange={e => pickClient(e.target.value)}>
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
      <input id="orc-telefone" className={inputClass} type="tel" value={clientPhone} onChange={event => typePhone(event.target.value)} />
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
            onClick={() => update(current => ({ items: current.items.filter(other => other.key !== item.key) }))}
            disabled={items.length === 1}
            aria-label={`Remover item ${index + 1}`}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" className={secondaryButton} onClick={() => update(current => ({ items: [...current.items, newItem()] }))}>
        <Plus size={16} aria-hidden="true" /> Adicionar item
      </button>
      <p className="text-sm text-gray-700" aria-live="polite">
        Total estimado: <strong>{formatCents(previewTotal(items))}</strong>. O valor final aparece depois de salvar.
      </p>
    </fieldset>
  );
  const validityField = (
    <Field id="orc-validade" label="Válido até (opcional)">
      <input id="orc-validade" type="date" min={today} className={inputClass} value={validUntil} onChange={e => update({ validUntil: e.target.value })} />
    </Field>
  );
  const notesField = (
    <Field id="orc-notas" label="Observações (opcional)" hint="Prazo, forma de pagamento, o que não está incluso.">
      <textarea id="orc-notas" className={inputClass} rows={3} maxLength={4000} value={notes} onChange={e => { editedSuggestion(); update({ notes: e.target.value }); }} />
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
        <form onSubmit={e => { e.preventDefault(); void send(); }} className={`${cardClassRoomy} space-y-5 ${simpleScope}`} noValidate aria-label="Dados do orçamento">
          <SectionTitle id="orc-editor">{saved ? 'Orçamento' : 'Novo orçamento'}</SectionTitle>
          {kept && !busy && saved === first && (
            <div className="text-base text-gray-700">
              <p>{t.guardado}</p>
              <LinkButton onClick={onRestart}>{t.doZero}</LinkButton>
            </div>
          )}
          {/* A price changed while it is on its way would show here, and not to the client */}
          <fieldset disabled={busy} className="min-w-0 space-y-5">
            <Field id="orc-nome" label={t.cliente} hint={phoneOf ? t.semCelular(phoneOf) : undefined}>
              <input id="orc-nome" className={simpleInput} autoComplete="off" value={clientName} onChange={e => update({ clientName: e.target.value })} />
            </Field>
            <Field id="orc-titulo" label={t.oQue}>
              <input id="orc-titulo" className={simpleInput} maxLength={200} placeholder={t.oQueExemplo} value={title} onChange={e => update({ title: e.target.value })} />
            </Field>
            {short ? (
              <Field id="orc-preco" label={t.quanto(currencySymbol())}>
                <input id="orc-preco" className={simpleInput} inputMode="decimal" placeholder="180,00" value={price} onChange={e => items[0] && setItem(items[0].key, { price: e.target.value })} />
              </Field>
            ) : itemFields}
            {/* What was written before and goes with the quote is never out of sight */}
            <MoreOptions open={unfolded}>
              {clients.length > 0 && clientSelect}
              {phoneField}
              <QuoteAssist providerId={providerId} onApply={applySuggestion} />
              {short && <Button variant="secondary" onClick={split}>{t.separar}</Button>}
              {validityField}
              {notesField}
            </MoreOptions>
          </fieldset>
          <ErrorAlert error={error} />
          {message && <p role="status" className="text-base text-green-700">{message}</p>}
          {saved && message === t.pronto ? (
            <a href={quoteWhatsAppUrl(saved)} target="_blank" rel="noopener noreferrer" className={simpleButton}>
              <MessageCircle size={18} aria-hidden="true" /> {t.abrir}
            </a>
          ) : (
            <Button type="submit" variant="simple" disabled={busy}>{busy ? t.enviando : t.enviar}</Button>
          )}
          <div className="flex flex-wrap gap-x-6">
            <LinkButton disabled={busy} onClick={() => void persist(false)}>{theirs ? 'Salvar alterações' : t.salvar}</LinkButton>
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
              <input id="orc-titulo" className={inputClass} placeholder="Ex.: Pintura da sala" value={title} onChange={e => update({ title: e.target.value })} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {clientSelect}
              <Field id="orc-nome" label="Nome do cliente">
                <input id="orc-nome" className={inputClass} value={clientName} onChange={e => update({ clientName: e.target.value })} />
              </Field>
              {phoneField}
            </div>

            <QuoteAssist providerId={providerId} onApply={applySuggestion} />

            {itemFields}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {validityField}
            </div>
            {notesField}
            {theirs && (
              <p className="text-xs text-gray-500">Este orçamento já foi enviado: ao salvar, o cliente passa a ver a versão nova pelo mesmo link.</p>
            )}
            <ErrorAlert error={error} />
            {message && <p role="status" className="text-sm text-green-700">{message}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" className={theirs ? primaryButton : secondaryButton} disabled={busy}>
                {busy ? 'Salvando…' : saved ? 'Salvar alterações' : 'Salvar rascunho'}
              </button>
              {!theirs && (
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
  const { search, hash, state } = useLocation();
  const navigate = useNavigate();
  const data = useAsync(async () => ({ quotes: await listQuotes(provider.id), clients: await listClients(provider.id), today: todayInSaoPaulo() }), provider.id);
  const presetClient = params.get('cliente') ?? '';
  const { reload } = data;
  const known = (id: string): QuoteRow | null => {
    const listed = data.data?.quotes.find(item => item.id === id) ?? null;
    const last = latest.get(id);
    return last?.provider_id === provider.id && !(listed && listed.updated_at > last.updated_at) ? last : listed;
  };
  // Who comes back to the list before the answer reads that it is being saved, and then finds it there
  const waiting = [...onTheirWay].filter(([id, { providerId, failed }]) => providerId === provider.id && !(failed && isAnswered(known(id))));
  useEffect(() => {
    for (const { answer } of onTheirWay.values()) void answer.then(() => reload());
  }, [reload]);
  const form = useOpenForm();
  const freshId = () => {
    const id = newId();
    given.set(id, provider.id);
    return id;
  };

  /** The address of a new quote: one that was typed and not saved goes on, the last one first (from the card of a client, theirs). */
  const begin = (clientId: string): string => {
    for (const key of journey.isNew ? draftKeys(QUOTE_DRAFT) : []) {
      const id = key.slice(QUOTE_DRAFT.length);
      const draft = readDraft<QuoteTyped>(key);
      // One that is on the server, or that was tried and may have got there, is opened from the list
      if (!draft || draft.tried || onTheirWay.has(id) || known(id) || (clientId && draft.client?.id !== clientId)) continue;
      // A new id: another tab may still be writing under the old one, and the last to be saved would take its place
      const next = freshId();
      clearDraft(key);
      // Under "Novo orçamento" it may be for somebody else now, and a number typed before goes with the name as well
      writeDraft<QuoteTyped>(QUOTE_DRAFT + next, !clientId && draft.clientPhone
        ? { ...draft, client: { id: clientOf(draft)?.id ?? '', name: draft.clientName, phone: draft.clientPhone }, clientPhone: null }
        : draft);
      return `${NEW}-${next}`;
    }
    return `${NEW}-${freshId()}`;
  };
  const place = (to: string) => navigate({ search, hash: to }, { replace: true, state });
  // From the card of a client, or "Fazer outro orçamento": it gets its id here
  const isNew = form.open.startsWith(`${NEW}-`);
  const id = isNew ? form.open.slice(NEW.length + 1) : form.open;
  const open = known(id);
  const foreign = isNew && !open && given.get(id) !== provider.id && onTheirWay.get(id)?.providerId !== provider.id && !readDraft(QUOTE_DRAFT + id);
  const unnamed = data.data !== undefined && (hash === `#${NEW}` || (presetClient !== '' && !hash) || foreign);
  const name = useEffectEvent(() => place(begin(presetClient)));
  useEffect(() => {
    if (unnamed) name();
  }, [unnamed]);

  if ((data.loading && !data.data) || unnamed) return <PageStatus />;
  // Tried before this page was opened, and not in the list: whether it got there is found out by trying again
  const lost = (journey.isNew && data.data ? draftKeys(QUOTE_DRAFT) : []).flatMap(key => {
    const other = key.slice(QUOTE_DRAFT.length);
    const values = readDraft<QuoteTyped>(key);
    return values?.tried && !onTheirWay.has(other) && !known(other) ? [[other, { values, failed: true }] as const] : [];
  });
  // What else is on its way, or did not get there: said in the list, and above a new quote
  const lines = [...waiting, ...lost].filter(([other]) => other !== id).map(([other, { values, failed }]) => (
    <div key={other} role="status" className="text-base text-gray-700">
      {(failed ? t.falhou : t.salvando)(values.title, values.clientName)}
      {failed && <LinkButton onClick={() => form.show(known(other) ? other : `${NEW}-${other}`)}>{t.tentar}</LinkButton>}
    </div>
  ));

  if (data.data && (open || isNew)) {
    return (
      <>
        {journey.isNew && isNew && lines.length > 0 && <div className="mx-auto mb-5 max-w-xl">{lines}</div>}
        <Editor
          key={id}
          id={id}
          providerId={provider.id}
          providerName={provider.display_name}
          clients={data.data.clients}
          initial={open}
          defaultClient={presetClient}
          today={data.data.today}
          onChanged={data.reload}
          onClose={form.close}
          simple={journey.isNew}
          onRestart={() => { forget(id); place(`${NEW}-${freshId()}`); }}
        />
      </>
    );
  }

  return (
    <div className={`space-y-5 ${journey.isNew ? `mx-auto max-w-xl ${simpleScope}` : ''}`}>
      <ErrorAlert error={data.error} withAction onRetry={data.reload} />
      <button type="button" className={primaryButton} onClick={() => form.show(begin(''))}>
        <Plus size={16} aria-hidden="true" /> Novo orçamento
      </button>
      {lines}
      {data.data?.quotes.length === 0 && !data.loading && lines.length === 0 && (
        <EmptyState>
          Você ainda não fez orçamentos. Monte um com os itens e preços, envie o link ao cliente e acompanhe se ele aceitou.
        </EmptyState>
      )}
      <ul className="space-y-3">
        {(data.data?.quotes ?? []).map(({ id }) => known(id)).map(quote => quote && (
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
