import React from 'react';

/** A setting that is on or off: the whole line is the switch, drawn as the ones of the phone's own settings (DD237). */
const SwitchRow: React.FC<{ label: string; on: boolean; onToggle: () => void; className?: string }> = ({ label, on, onToggle, className = '' }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    className={`flex min-h-12 items-center gap-3 px-4 py-3 text-base font-semibold text-gray-800 ${className}`.trim()}
    onClick={onToggle}
  >
    <span className="flex-1 text-left">{label}</span>
    {/* On and off differ by the side of the knob, not only by the colour */}
    <span aria-hidden="true" className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${on ? 'justify-end bg-primary' : 'bg-gray-500'}`}>
      <span className="size-5 rounded-full bg-white" />
    </span>
  </button>
);

export default SwitchRow;
