import React, { useRef, useState } from 'react';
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
  const [busy, setBusy] = useState(false);
  // A second click can arrive before the screen redraws with the button off
  const running = useRef(false);
  if (!asking) {
    return (
      <button type="button" className={secondaryButton} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2" role="group" aria-label={question}>
      <span className="text-sm text-gray-700 basis-full sm:basis-auto">{question}</span>
      <button
        type="button"
        className={dangerButton}
        disabled={disabled || busy}
        onClick={async () => {
          if (running.current) return;
          running.current = true;
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            running.current = false;
            setBusy(false);
            setAsking(false);
          }
        }}
      >
        {busy ? 'Aguarde…' : confirmLabel}
      </button>
      <button type="button" className={secondaryButton} disabled={busy} onClick={() => setAsking(false)}>
        Voltar
      </button>
    </span>
  );
};
