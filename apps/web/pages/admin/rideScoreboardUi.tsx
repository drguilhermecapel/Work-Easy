import type { ReactNode } from 'react';
import { inputClass, primaryButton } from '../../components/admin/styles';
import { Field } from '../../components/admin/ui';

// Fields of the scoreboard forms: every control has its label; the database checks every rule.

type Change = (value: string) => void;
export function TextField({ id, label, value, onChange, hint, max = 200, required = true }: { id: string; label: string; value: string; onChange: Change; hint?: string; max?: number; required?: boolean }) {
  return (
    <Field id={id} label={label} hint={hint}>
      <input id={id} type="text" className={inputClass} required={required} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
export function DateField({ id, label, value, onChange, required = true, type = 'date', hint }: { id: string; label: string; value: string; onChange: Change; required?: boolean; type?: 'date' | 'datetime-local'; hint?: string }) {
  return (
    <Field id={id} label={label} hint={hint}>
      <input id={id} type={type} className={inputClass} required={required} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
export function SelectField({ id, label, value, onChange, options, empty = 'Selecione' }: { id: string; label: string; value: string; onChange: Change; options: [value: string, label: string][]; empty?: string }) {
  return (
    <Field id={id} label={label}>
      <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{empty}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}
export function FormFrame({ id, title, intro, busy, disabled, save, onSubmit, children, message, extra }: { id: string; title: string; intro: string; busy: boolean; disabled?: boolean; save: string; onSubmit: () => void; children: ReactNode; message: ReactNode; extra?: ReactNode }) {
  return (
    <form
      aria-labelledby={id}
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h3 id={id} className="text-lg font-semibold text-gray-900">
        {title}
      </h3>
      <p className="text-sm text-gray-700">{intro}</p>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryButton} disabled={busy || disabled} aria-busy={busy}>
          {save}
        </button>
        {extra}
      </div>
      {message}
    </form>
  );
}
export const Problem = ({ text }: { text: string }) =>
  text ? (
    <p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
      {text}
    </p>
  ) : null;
