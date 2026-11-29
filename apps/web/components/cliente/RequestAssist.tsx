import { useState, type ReactElement } from 'react';
import { findArea, findOccupation } from '../../catalog';
import { features } from '../../config/features';
import { useAsync } from '../../lib/useAsync';
import { REQUEST_ASSIST_LIMITS, aiPilotAvailable, suggestRequest, trackSuggestion, type RequestSuggestion } from '../../services/aiAssist';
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
  const [when, setWhen] = useState('');
  const [details, setDetails] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const occupation = findOccupation(result?.occupation_slug);
  const area = occupation ? findArea(occupation.areaSlug)?.name : null;
  const description = [summary.trim(), details.trim()].filter(Boolean).join('\n');

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      const suggestion = await suggestRequest(text, taskId);
      setResult(suggestion);
      setSummary(suggestion.summary);
      setOriginal(suggestion.summary);
      void trackSuggestion(suggestion.suggestion_id, 'shown');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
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
          <Field id="pedido-ia-detalhe" label={area ? `Há algum detalhe sobre ${occupation?.name ?? area} que o profissional precisa saber?` : 'Há algum detalhe que falta?'} hint="Opcional. Inclua medidas ou quantidades apenas se você souber.">
            <input id="pedido-ia-detalhe" className={inputClass} value={details} maxLength={300} onChange={event => setDetails(event.target.value)} />
          </Field>
          <Field id="pedido-ia-quando" label="Quando você precisa do serviço?" hint="Opcional.">
            <input id="pedido-ia-quando" className={inputClass} value={when} maxLength={200} onChange={event => setWhen(event.target.value)} />
          </Field>
          {result.urgent && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={urgent} onChange={event => setUrgent(event.target.checked)} /> Você confirma que é urgente?</label>}
          <button type="button" className={secondaryButton} disabled={!summary.trim() || description.length > REQUEST_ASSIST_LIMITS.max} onClick={() => {
            void trackSuggestion(result.suggestion_id, summary !== original || details.trim() ? 'edited' : 'applied');
            onApply({ occupationSlug: occupation?.slug ?? null, description, when: when.trim(), urgent, suggestionId: result.suggestion_id });
          }}>Usar rascunho no pedido</button>
        </>
      ) : (
        <>
          <Field id="pedido-ia-descricao" label="O que você precisa resolver?">
            <textarea id="pedido-ia-descricao" className={inputClass} rows={4} maxLength={REQUEST_ASSIST_LIMITS.max} value={text} onChange={event => setText(event.target.value)} />
          </Field>
          <ErrorAlert error={error} />
          <button className={secondaryButton} type="button" disabled={busy || text.trim().length < REQUEST_ASSIST_LIMITS.min} onClick={() => void ask()}>
            {busy ? 'Organizando…' : 'Gerar rascunho'}
          </button>
        </>
      )}
      <button type="button" className={secondaryButton} disabled={busy} onClick={() => {
        if (result) void trackSuggestion(result.suggestion_id, 'rejected');
        onManual(text);
      }}>Continuar manualmente</button>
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
