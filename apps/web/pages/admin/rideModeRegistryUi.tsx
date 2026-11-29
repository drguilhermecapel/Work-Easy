import { useId, useState, type ReactNode } from 'react';
import { inputClass, secondaryButton } from '../../components/admin/styles';
import { EmptyState, Field } from '../../components/admin/ui';
import { row } from './rideRegistryFormat';

export type ChoiceOption = { value: string; label: string };
export function Choice({ label, value, onChange, options, disabled = false }: {
  label: string; value: string; onChange: (v: string) => void; options: ChoiceOption[]; disabled?: boolean;
}) {
  const id = useId();
  return <Field id={id} label={label}><select id={id} className={inputClass} required disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Selecione</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select></Field>;
}
export function Note({ label, value, onChange, max = 120 }: { label: string; value: string; onChange: (v: string) => void; max?: number }) {
  const id = useId();
  return <Field id={id} label={label}><input id={id} className={inputClass} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
export function LocalTime({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return <Field id={id} label={label}><input id={id} className={inputClass} type="datetime-local" required value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
export function Percent({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return <Field id={id} label={label} hint="Percentual de 0 a 100, com até duas casas decimais."><input id={id} className={inputClass} inputMode="decimal" required value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}
/** One editor at a time per registry; server reads supply the list after each successful save. */
export function RegistryList<T>({ title, add, items, identify, label, summary, form }: {
  title: string; add: string; items: T[]; identify: (item: T) => string; label: (item: T) => string;
  summary: (item: T) => ReactNode; form: (item: T | undefined, close: () => void) => ReactNode;
}) {
  const id = useId();
  const [editing, setEditing] = useState<string | null>(null);
  return <section aria-labelledby={id} className="space-y-3">
    <h3 id={id} className="text-lg font-semibold">{title}</h3>
    {items.length === 0 && <EmptyState>Nenhum cadastro nesta lista.</EmptyState>}
    <ul className="space-y-3">{items.map((item) => {
      const key = 'row:' + identify(item);
      return <li className={row} key={key}>
        <h4 className="font-semibold">{label(item)}</h4>{summary(item)}
        <button type="button" className={secondaryButton} aria-expanded={editing === key} onClick={() => setEditing(editing === key ? null : key)}>Alterar {label(item)}</button>
        {editing === key && <div key={key}>{form(item, () => setEditing(null))}</div>}
      </li>;
    })}</ul>
    {editing === 'new' ? form(undefined, () => setEditing(null)) :
      <button type="button" className={secondaryButton} onClick={() => setEditing('new')}>{add}</button>}
  </section>;
}
