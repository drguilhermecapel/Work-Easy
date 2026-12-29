import React, { useRef, useState } from 'react';
import { falha } from '../../copy/comum/falha';
import { proposta as t } from '../../copy/trabalho/proposta';
import { AppError } from '../../lib/errors';
import { trackStep } from '../../lib/journey';
import { quoteSuggestionNotes, suggestionDrafts, trackSuggestion, type QuoteSuggestion } from '../../services/aiAssist';
import { centsToInput, parseReaisToCents } from '../../services/proFormat';
import { MESSAGE_MAX, sendProposal, type OpenRequest } from '../../services/proMarketplace';
import { quoteTotalCents } from '../../services/quotes';
import { useLateNotice } from '../ui/useLateNotice';

export interface ProposalProps {
  providerId: string;
  request: OpenRequest;
  today: string;
  /** The commission of this occupation is on: the form says how much is left for the person. */
  recurring: boolean;
  onSent: (priceCents: number) => void;
  onCancel: () => void;
}

/** What both proposal forms do (the old one and the simple one of plan QT-10): fields, AI draft, fee and sending. */
export const useProposal = ({ providerId, request, recurring, onSent }: Pick<ProposalProps, 'providerId' | 'request' | 'recurring' | 'onSent'>, uiVersion: 'atual' | 'nova', kept?: { price: string; message: string; validUntil: string }) => {
  const [price, setPriceText] = useState(kept?.price ?? '');
  const [message, setMessageText] = useState(kept?.message ?? '');
  const [validUntil, setValidUntil] = useState(kept?.validUntil ?? '');
  const late = useLateNotice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const enteredPrice = parseReaisToCents(price);
  const fee = recurring && enteredPrice !== null ? Math.floor(enteredPrice / 10) : null;
  const appliedSuggestion = useRef<string | undefined>(undefined);
  const edited = () => {
    void trackSuggestion(appliedSuggestion.current, 'edited');
    appliedSuggestion.current = undefined;
  };
  const apply = (suggestion: QuoteSuggestion) => {
    const lines = suggestionDrafts(suggestion).map(item => `• ${item.quantity} × ${item.description}`);
    const suggested = [quoteSuggestionNotes(suggestion), ...lines].filter(Boolean).join('\n');
    setMessageText(current => {
      const available = MESSAGE_MAX - current.trim().length - (current.trim() ? 2 : 0);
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
      if (total > 0) setPriceText(current => current.trim() ? current : centsToInput(total));
    }
    appliedSuggestion.current = suggestion.suggestion_id;
  };

  /** `availableFrom` runs at the moment of sending and may refuse with an AppError. */
  const submit = async (event: React.FormEvent, availableFrom: () => string) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const priceCents = parseReaisToCents(price);
      if (priceCents === null) throw new AppError('invalid_input', { message: t.precoInvalido });
      const availableFromDay = availableFrom();
      trackStep('resposta', 'proposta_enviada', 'start', { hasAccount: true, uiVersion });
      await sendProposal({ providerId, requestId: request.id, priceCents, message, validUntilDay: validUntil, availableFromDay });
      trackStep('resposta', 'proposta_enviada', 'done', { hasAccount: true, uiVersion });
      trackStep('resposta', 'jornada', 'done', { hasAccount: true, uiVersion });
      onSent(priceCents);
    } catch (err) {
      setError(err);
      late.failed(falha.oQue.resposta, err);
      setBusy(false);
    }
  };

  return {
    price,
    setPrice: (value: string) => { edited(); setPriceText(value); },
    message,
    setMessage: (value: string) => { edited(); setMessageText(value); },
    validUntil,
    setValidUntil,
    fee,
    /** What is left for the person after the fee; null while there is nothing to say. */
    net: fee !== null && enteredPrice !== null ? enteredPrice - fee : null,
    busy,
    error,
    apply,
    submit,
  };
};
