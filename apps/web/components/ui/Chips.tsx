import React, { useId } from 'react';

export interface ChipOption {
  value: string;
  label: string;
}

const chipClass = (checked: boolean) =>
  `inline-flex min-h-12 items-center rounded-3xl border px-4 py-2 text-base font-medium focus-within:ring-2 focus-within:ring-primary/40 ${
    checked ? 'border-primary bg-primary text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
  }`;

/**
 * Short answers side by side (plan FD-06), built on real radio buttons (one answer) or checkboxes (`multiple`), so
 * the arrow keys, Space and screen readers work as everywhere else. The question is the group's legend.
 */
const Chips: React.FC<
  { legend: string; options: readonly ChipOption[]; hideLegend?: boolean; error?: string | null } & (
    | { multiple?: false; value: string | null; onChange: (value: string) => void }
    | { multiple: true; value: readonly string[]; onChange: (value: string[]) => void }
  )
> = props => {
  const { legend, options, hideLegend = false, error } = props;
  const name = useId();
  const isChecked = (value: string) => (props.multiple ? props.value.includes(value) : props.value === value);
  const toggle = (value: string) => {
    if (props.multiple) {
      props.onChange(props.value.includes(value) ? props.value.filter(item => item !== value) : [...props.value, value]);
    } else {
      props.onChange(value);
    }
  };
  return (
    <fieldset aria-describedby={error ? `${name}-erro` : undefined} aria-invalid={error ? true : undefined}>
      <legend className={hideLegend ? 'sr-only' : 'block text-base font-semibold text-gray-800 mb-2'}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(option => {
          const checked = isChecked(option.value);
          return (
            <label key={option.value} className={chipClass(checked)}>
              <input
                type={props.multiple ? 'checkbox' : 'radio'}
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => toggle(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      {error && (
        <p id={`${name}-erro`} className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
};

export default Chips;
