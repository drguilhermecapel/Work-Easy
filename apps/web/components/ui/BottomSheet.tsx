import React, { ReactNode, useId } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../../lib/useFocusTrap';
import { kit } from '../../copy/comum/kit';

/**
 * Sheet that rises from the bottom of the screen (plan FD-06). Modal by default: focus moves in, Tab stays inside,
 * Escape, the backdrop and "Fechar" close it, and focus goes back to the control that opened it. With
 * `modal={false}` it sits over a map without a backdrop and without holding focus, so the map stays usable.
 */
const BottomSheet: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Fixed at the bottom of the sheet: usually the main action. */
  footer?: ReactNode;
  modal?: boolean;
}> = ({ open, title, onClose, children, footer, modal = true }) => {
  const sheetRef = useFocusTrap<HTMLDivElement>(open && modal, onClose);
  const id = useId();
  if (!open) return null;

  const sheet = (
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal={modal ? 'true' : undefined}
      aria-labelledby={`${id}-titulo`}
      tabIndex={-1}
      className="w-full max-w-lg rounded-t-2xl bg-white shadow-2xl max-h-[75dvh] flex flex-col"
    >
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-5 py-3">
        <h2 id={`${id}-titulo`} className="text-lg font-bold text-gray-800">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={kit.close}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-50"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4 text-base text-gray-700">{children}</div>
      {footer && <div className="border-t border-gray-100 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
    </div>
  );

  if (!modal) {
    return <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center">{sheet}</div>;
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {sheet}
    </div>
  );
};

export default BottomSheet;
