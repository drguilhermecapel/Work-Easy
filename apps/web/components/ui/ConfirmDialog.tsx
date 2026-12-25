import React, { ReactNode, useId } from 'react';
import { useFocusTrap } from '../../lib/useFocusTrap';
import { dangerButton, primaryButton, secondaryButton } from './classes';

/**
 * Modal question with two answers. Focus moves into it (to "cancel", the harmless answer), Tab stays
 * inside, Escape and the backdrop cancel, and focus goes back to the control that opened it.
 */
const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** The confirmation destroys something: red button. */
  danger?: boolean;
  /** The confirmed action is running: both answers are off. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, children, confirmLabel, cancelLabel = 'Cancelar', danger = false, busy = false, onConfirm, onCancel }) => {
  const dialogRef = useFocusTrap<HTMLDivElement>(open, () => {
    if (!busy) onCancel();
  });
  const id = useId();
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={children ? `${id}-texto` : undefined}
        tabIndex={-1}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
      >
        <h2 id={`${id}-titulo`} className="text-lg font-bold text-gray-800">
          {title}
        </h2>
        {children && (
          <div id={`${id}-texto`} className="mt-2 text-sm text-gray-700">
            {children}
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButton} disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={danger ? dangerButton : primaryButton} disabled={busy} onClick={onConfirm}>
            {busy ? 'Aguarde…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
