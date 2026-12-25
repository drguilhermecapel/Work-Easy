import React, { ReactNode } from 'react';
import { Check } from 'lucide-react';

/**
 * One answer of a simple screen as a button (plan FD-06): a tap chooses it, and the question may go on by itself
 * (StepFlow `next`). Chips are for answers that wait for "Continuar": they are radio buttons, and there the arrow keys
 * choose too.
 */
const OptionButton: React.FC<
  React.ComponentProps<'button'> & {
    selected: boolean;
    /** Before the words; the check mark takes its place once this is the answer. */
    icon?: ReactNode;
    note?: string;
  }
> = ({ selected, icon, note, children, ...rest }) => (
  <button
    type="button"
    aria-pressed={selected}
    className={`flex w-full min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-left text-base font-medium ${
      selected ? 'border-primary bg-primary text-white' : 'border-gray-200 bg-white text-gray-800 hover:border-primary'
    }`}
    {...rest}
  >
    {icon && (selected ? <Check size={20} aria-hidden="true" className="shrink-0" /> : icon)}
    <span>
      {children}
      {note && <span className={`block text-base font-normal ${selected ? '' : 'text-gray-600'}`.trim()}>{note}</span>}
    </span>
  </button>
);

export default OptionButton;
