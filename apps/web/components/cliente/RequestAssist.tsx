import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { findOccupation } from '../../catalog';
import { features } from '../../config/features';
import { useAsync } from '../../lib/useAsync';
import { REQUEST_ASSIST_LIMITS, aiPilotAvailable, suggestRequest, trackSuggestion, type RequestSuggestion } from '../../services/aiAssist';
import { REQUEST_CLARIFICATION_LABELS } from '../../supabase/functions/_shared/assist';
import AiConsent from '../AiConsent';
import ErrorAlert from '../ErrorAlert';
import { Field } from '../pro/ui';
import { inputClass, secondaryButton } from '../pro/styles';

interface AppliedRequest {
  occupationSlug: string | null;
  description: string;
  when: string;
  urgent: boolean;
  suggestionId?: string;
}

function RequestDraft({ initial, onApply, onManual }: {
  initial: string;
  onApply(value: AppliedRequest): void;
  onManual(text: string): void;
}): ReactElement {
  const [taskId] = useState(() => crypto.randomUUID());
  const [text, setText] = useState(initial.slice(0, REQUEST_ASSIST_LIMITS.max));
  const [result, setResult] = useState<RequestSuggestion | null>(null);
  const [original, setOriginal] = useState('');
  const [summary, setSummary] = useState('');
  const [answer, setAnswer] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const pending = useRef<{ textChanged: boolean } | null>(null);
  useLayoutEffect(() => () => {
    pending.current = null;
  }, []);

  const occupation = findOccupation(result?.occupation_slug);
  const clarification = occupation ? result?.clarification : undefined;
  const when = clarification === 'prazo' ? answer.trim() : '';
  const details = clarification && clarification !== 'prazo' ? answer.trim() : '';
  const description = [summary.trim(), details].filter(Boolean).join('\n');

  async function ask() {
    if (pending.current) return;
    const request = { textChanged: false };
    pending.current = request;
    setBusy(true);
    setError(null);
    try {
      const suggestion = await suggestRequest(text, taskId);
      if (pending.current !== request || request.textChanged) return;
      setResult(suggestion);
      setSummary(suggestion.summary);
      setOriginal(suggestion.summary);
      void trackSuggestion(suggestion.suggestion_id, 'shown');
    } catch (err) {
      if (pending.current === request && !request.textChanged) setError(err);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-purple-100 p-4" aria-label="Organizar pedido">
      <p className="text-sm text-gray-700">Conte o que precisa. Evite endereços completos, nomes, contatos e dados de saúde.</p>
      {result ? (
        <>
          <p className="text-sm">Serviço sugerido: <strong>{occupation?.name ?? 'Escolha no catálogo abaixo'}</strong></p>
          <Field id="pedido-ia-resumo" label="Resumo sugerido" hint="Confira os fatos. Você pode editar o resumo agora ou na descrição do pedido.">
            <textarea id="pedido-ia-resumo" className={inputClass} rows={4} maxLength={2000} value={summary} onChange={event => setSummary(event.target.value)} />
          </Field>
          {clarification && (
            <Field id="pedido-ia-detalhe" label={REQUEST_CLARIFICATION_LABELS[clarification]} hint="Opcional. Responda se souber.">
              <input id="pedido-ia-detalhe" className={inputClass} value={answer} maxLength={clarification === 'prazo' ? 200 : 300} onChange={event => setAnswer(event.target.value)} />
            </Field>
          )}
          {result.urgent && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={urgent} onChange={event => setUrgent(event.target.checked)} /> Você confirma que é urgente?</label>}
          <button type="button" className={secondaryButton} disabled={!summary.trim() || description.length > REQUEST_ASSIST_LIMITS.max} onClick={() => {
            void trackSuggestion(result.suggestion_id, summary !== original || answer.trim() || urgent ? 'edited' : 'applied');
            onApply({ occupationSlug: occupation?.slug ?? null, description, when, urgent, suggestionId: result.suggestion_id });
          }}>Usar rascunho no pedido</button>
        </>
      ) : (
        <>
          <Field id="pedido-ia-descricao" label="O que você precisa resolver?">
            <textarea
              id="pedido-ia-descricao"
              className={inputClass}
              rows={4}
              maxLength={REQUEST_ASSIST_LIMITS.max}
              value={text}
              onChange={event => {
                if (pending.current) pending.current.textChanged = true;
                setText(event.target.value);
              }}
            />
          </Field>
          <ErrorAlert error={error} />
          <button className={secondaryButton} type="button" disabled={busy || text.trim().length < REQUEST_ASSIST_LIMITS.min} onClick={() => void ask()}>
            {busy ? 'Organizando…' : 'Gerar rascunho'}
          </button>
        </>
      )}
      <button type="button" className={secondaryButton} onClick={() => {
        pending.current = null;
        if (result) void trackSuggestion(result.suggestion_id, 'rejected');
        onManual(text);
      }}>{result ? 'Continuar com meu texto' : 'Continuar manualmente'}</button>
    </div>
  );
}

export default function RequestAssist({ accountId, initial, onApply, onManual }: {
  accountId: string;
  initial: string;
  onApply(value: AppliedRequest): void;
  onManual(text: string): void;
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  const access = useAsync(() => aiPilotAvailable('request_assist'), accountId);
  if (!features.aiAssistInBuild || !access.data) return null;
  return open ? (
    <div className="space-y-2">
      <AiConsent>
        <RequestDraft
          initial={initial}
          onManual={text => { onManual(text); setOpen(false); }}
          onApply={value => { onApply(value); setOpen(false); }}
        />
      </AiConsent>
    </div>
  ) : <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>Organizar descrição com IA</button>;
}
