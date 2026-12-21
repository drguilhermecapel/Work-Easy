import React, { useId, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import BottomSheet from './BottomSheet';
import Chips, { type ChipOption } from './Chips';
import { kit } from '../../copy/comum/kit';

/** Up to this many answers fit side by side as chips; more open a list in a bottom sheet. */
export const CHIP_LIMIT = 5;

/**
 * One answer out of a list (plan FD-06), in place of the native select: up to 5 answers show as chips; above that, a
 * button with the current answer opens the full list in a bottom sheet, big enough to touch and to read.
 */
const Select: React.FC<{
  label: string;
  options: readonly ChipOption[];
  value: string | null;
  onChange: (value: string) => void;
  error?: string | null;
  /** The screen's title already asks the question (StepFlow): the label stays for screen readers only. */
  hideLabel?: boolean;
}> = ({ label, options, value, onChange, error, hideLabel = false }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  if (options.length <= CHIP_LIMIT) {
    return <Chips legend={label} hideLegend={hideLabel} options={options} value={value} onChange={onChange} error={error} />;
  }
  const chosen = options.find(option => option.value === value);
  return (
    <div>
      <span id={`${id}-rotulo`} className={hideLabel ? 'sr-only' : 'block text-base font-semibold text-gray-800 mb-2'}>
        {label}
      </span>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-labelledby={`${id}-rotulo ${id}-valor`}
        aria-describedby={error ? `${id}-erro` : undefined}
        aria-invalid={error ? true : undefined}
        onClick={() => setOpen(true)}
        className="flex w-full min-h-12 items-center justify-between gap-2 rounded-xl border border-field bg-white px-3 text-left text-base"
      >
        <span id={`${id}-valor`} className={chosen ? 'text-gray-800' : 'text-gray-500'}>
          {chosen?.label ?? kit.selectPlaceholder}
        </span>
        <ChevronDown size={20} aria-hidden="true" />
      </button>
      {error && (
        <p id={`${id}-erro`} className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <BottomSheet open={open} title={label} onClose={() => setOpen(false)}>
        <ul className="flex flex-col gap-1">
          {options.map(option => {
            const selected = option.value === value;
            return (
              <li key={option.value}>
                <button
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex w-full min-h-12 items-center justify-between gap-2 rounded-xl px-3 text-left text-base ${
                    selected ? 'bg-primary/10 font-bold text-primary' : 'text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  {option.label}
                  {selected && <Check size={20} aria-label={kit.selectChosen} />}
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </div>
  );
};

export default Select;
