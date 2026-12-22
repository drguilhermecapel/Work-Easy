import React, { useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { AppError } from '../../lib/errors';
import { proposta as t } from '../../copy/trabalho/proposta';
import { trackStep } from '../../lib/journey';
import { currencySymbol, formatCents } from '../../lib/money';
import { quoteSuggestionNotes, suggestionDrafts, trackSuggestion, type QuoteSuggestion } from '../../services/aiAssist';
import { centsToInput, parseReaisToCents } from '../../services/proFormat';
import { sendProposal, type OpenRequest } from '../../services/proMarketplace';
import { quoteTotalCents } from '../../services/quotes';
import ErrorAlert from '../ErrorAlert';
import QuoteAssist from './QuoteAssist';
import { inputClass, primaryButton, secondaryButton } from './styles';
import { Field } from './ui';

const ProposalForm: React.FC<{ providerId: string; request: OpenRequest; today: string; recurring: boolean; onSent: () => void; onCancel: () => void; uiVersion?: 'atual' | 'nova' }> = ({
  providerId,
  request,
  today,
  recurring,
  onSent,
  onCancel,
  uiVersion = 'atual',
}) => {
  const [price, setPrice] = useState('');
  const [message, setMessage] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const enteredPrice = parseReaisToCents(price);
  const estimatedFee = recurring && enteredPrice !== null ? Math.floor(enteredPrice / 10) : null;
  const prefix = `prop-${request.id}`;
  const appliedSuggestion = useRef<string | undefined>(undefined);
  const editedSuggestion = () => {
    void trackSuggestion(appliedSuggestion.current, 'edited');
    appliedSuggestion.current = undefined;
  };
  const apply = (suggestion: QuoteSuggestion) => {
    const lines = suggestionDrafts(suggestion).map(item => `• ${item.quantity} × ${item.description}`);
    const suggested = [quoteSuggestionNotes(suggestion), ...lines].filter(Boolean).join('\n');
    setMessage(current => {
      const available = 1000 - current.trim().length - (current.trim() ? 2 : 0);
      const parts: string[] = [];
      let left = available;
      for (const line of suggested.split('\n')) {
        if (line.length > left) break;
        parts.push(line);
        left -= line.length + 1;
      }
      return [current.trim(), parts.join('\n')].filter(Boolean).join('\n\n');
    });
    if (suggestion.items.length > 0 && suggestion.items.every(item => item.unit_price_cents !== null)) {
      const total = quoteTotalCents(suggestion.items.map(item => ({ ...item, unit_price_cents: item.unit_price_cents ?? 0 })));
      if (total > 0) setPrice(current => current.trim() ? current : centsToInput(total));
    }
    appliedSuggestion.current = suggestion.suggestion_id;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const priceCents = parseReaisToCents(price);
      if (priceCents === null) throw new AppError('invalid_input', { message: t.precoInvalido });
      trackStep('resposta', 'proposta_enviada', 'start', { hasAccount: true, uiVersion });
      await sendProposal({ providerId, requestId: request.id, priceCents, message, validUntilDay: validUntil, availableFromDay: availableFrom });
      trackStep('resposta', 'proposta_enviada', 'done', { hasAccount: true, uiVersion });
      trackStep('resposta', 'jornada', 'done', { hasAccount: true, uiVersion });
      onSent();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 border-t border-gray-100 pt-4" noValidate aria-label={t.enviar}>
      <QuoteAssist providerId={providerId} request={request} onApply={apply} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id={`${prefix}-preco`} label={t.preco(currencySymbol())}>
          <input id={`${prefix}-preco`} className={inputClass} inputMode="decimal" placeholder="180,00" value={price} onChange={e => { editedSuggestion(); setPrice(e.target.value); }} />
        </Field>
        <Field id={`${prefix}-validade`} label={t.validade}>
          <input id={`${prefix}-validade`} type="date" min={today} className={inputClass} value={validUntil} onChange={e => setValidUntil(e.target.value)} />
        </Field>
        <Field id={`${prefix}-disponivel`} label={t.disponivel}>
          <input id={`${prefix}-disponivel`} type="date" min={today} className={inputClass} value={availableFrom} onChange={e => setAvailableFrom(e.target.value)} />
        </Field>
      </div>
      {estimatedFee !== null && enteredPrice !== null && (
        <p className="text-sm">
          {t.comissao(formatCents(estimatedFee), formatCents(enteredPrice - estimatedFee))}
        </p>
      )}
      <Field id={`${prefix}-mensagem`} label={t.mensagem} hint={t.mensagemDica}>
        <textarea id={`${prefix}-mensagem`} className={inputClass} rows={3} maxLength={1000} value={message} onChange={e => { editedSuggestion(); setMessage(e.target.value); }} />
      </Field>
      <ErrorAlert error={error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primaryButton} disabled={busy}>
          <Send size={16} aria-hidden="true" /> {busy ? t.enviando : t.enviar}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {t.cancelar}
        </button>
      </div>
    </form>
  );
};

export default ProposalForm;
