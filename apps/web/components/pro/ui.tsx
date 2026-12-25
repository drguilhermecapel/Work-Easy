import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { dangerButton, secondaryButton } from './styles';

// The same in every area: defined once in components/ui.
export { default as Card } from '../ui/Card';
export { default as Field } from '../ui/Field';
export { default as Badge } from '../ui/Badge';
export { default as SectionTitle } from '../ui/SectionTitle';
export { default as EmptyState } from '../ui/EmptyState';

/** A destructive action asks once more before running. */
export const ConfirmButton: React.FC<{
  label: string;
  confirmLabel: string;
  question: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
}> = ({ label, confirmLabel, question, onConfirm, disabled }) => {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={secondaryButton} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2" role="group" aria-label={question}>
      <span className="text-sm text-gray-700">{question}</span>
      <button
        type="button"
        className={dangerButton}
        disabled={disabled}
        onClick={async () => {
          await onConfirm();
          setAsking(false);
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className={secondaryButton} onClick={() => setAsking(false)}>
        Voltar
      </button>
    </span>
  );
};

/** Copies a text to the clipboard and says so; falls back to a prompt-free message when copying is blocked. */
export const CopyButton: React.FC<{ text: string; label: string }> = ({ text, label }) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 3000);
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={secondaryButton} onClick={copy}>
        {state === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {label}
      </button>
      <span role="status" className="text-xs text-gray-500">
        {state === 'copied' ? 'Copiado.' : state === 'failed' ? 'Não foi possível copiar. Selecione o texto e copie.' : ''}
      </span>
    </span>
  );
};
