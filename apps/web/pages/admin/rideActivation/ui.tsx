import { useState, type ReactNode } from 'react';
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../../../components/admin/styles';
import { Field } from '../../../components/admin/ui';
import { isFuture, toInstant, useModeAction, whenSP } from '../../../components/mobility/modes/modeState';
import { fieldLabel, showValue } from './format';
import { rideActivation, type ActivationDomain, type StateRecord } from '../../../services/rideActivation';

// Pieces shared by the panels of the release console: switches, the evidence fields of a
// proposal, the immediate "Desligar" with its reason, and the before/after of a change.

export type PanelProps = { reload: () => void };

/** Before and after, side by side, with the changed rows marked. */
export function ChangeTable({ caption, before, after }: { caption: string; before: StateRecord | null; after: StateRecord }) {
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after)])).filter((k) => k !== 'readiness');
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <caption className="pb-1 text-left font-semibold text-gray-900">{caption}</caption>
        <thead>
          <tr className="border-b border-gray-200">
            <th scope="col" className="py-1 pr-3">Campo</th>
            <th scope="col" className="py-1 pr-3">Antes</th>
            <th scope="col" className="py-1">Depois</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const was = before ? showValue(k, before[k]) : '—';
            const will = showValue(k, after[k]);
            const changed = was !== will;
            return (
              <tr key={k} className={'border-b border-gray-100 ' + (changed ? 'bg-amber-50 font-semibold' : '')}>
                <th scope="row" className="py-1 pr-3 font-medium">
                  {fieldLabel(k)}
                  {changed && <span className="sr-only"> (muda)</span>}
                </th>
                <td className="py-1 pr-3">{was}</td>
                <td className="py-1">{will}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The current live state of one record. */
export function StateList({ title, state }: { title: string; state: object }) {
  const entries = Object.entries(state as StateRecord).filter(([k]) => k !== 'readiness');
  return (
    <div>
      <h4 className="font-semibold text-gray-900">{title}</h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-600">{fieldLabel(k)}</dt>
            <dd className="text-gray-900">{showValue(k, v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className={on ? primaryButton : secondaryButton} aria-pressed={on} onClick={() => onChange(!on)}>
      {label}
    </button>
  );
}

export function TextInput({ id, label, value, onChange, hint, max = 160, required = true, type = 'text' }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string; max?: number; required?: boolean; type?: 'text' | 'time' | 'datetime-local' }) {
  return (
    <Field id={id} label={label} hint={hint}>
      <input id={id} type={type} className={inputClass} required={required} maxLength={type === 'text' ? max : undefined} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function ProposeFrame({ id, title, intro, busy, onSubmit, children, message }: { id: string; title: string; intro: string; busy: boolean; onSubmit: () => void; children: ReactNode; message: ReactNode }) {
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
      <button type="submit" className={primaryButton} disabled={busy} aria-busy={busy}>
        Enviar proposta
      </button>
      {message}
    </form>
  );
}

/** One option of a partial stop: the switch sent as target.switch ('' stops everything). */
export type StopPart = [value: string, label: string];

/**
 * "Desligar": one administrator, at once, with a reason. With `parts`, only part of the record
 * may be turned off; with `shorten`, an optional instant ahead brings the validity forward
 * instead (the server never extends anything).
 */
export function DisableForm({ id, domain, target, what, reload, parts, shorten = false }: { id: string; domain: ActivationDomain; target: StateRecord; what: string; reload: () => void; parts?: StopPart[]; shorten?: boolean }) {
  const action = useModeAction(reload);
  const [reason, setReason] = useState('');
  const [part, setPart] = useState('');
  const [at, setAt] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    const text = reason.trim();
    const until = at ? toInstant(at) : null;
    if (!text) return setProblem('Informe o motivo do desligamento.');
    if (at && !isFuture(until)) return setProblem('Informe um horário futuro para encurtar, ou deixe em branco.');
    setProblem('');
    const body: StateRecord = { ...target, ...(part ? { switch: part } : {}), ...(until ? { until } : {}) };
    const partLabel = parts?.find(([v]) => v === part)?.[1];
    void action.run('disable:' + domain + JSON.stringify(body) + text, async (key) => {
      const stop = await rideActivation.disable(domain, body, text, key);
      setReason('');
      setAt('');
      if (stop.changed === false) return `Nada mudou: já estava desligado ou já termina antes disso (${what}).`;
      if (until && !part) return `Encurtamento registrado: ${what} termina em ${whenSP(until)}.`;
      return partLabel && part ? `Desligamento registrado (${what}: ${partLabel.toLowerCase()}).` : `Desligamento registrado (${what}).`;
    });
  }
  return (
    <form
      aria-label={'Desligar ' + what}
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="min-w-48 flex-1">
        <TextInput id={id} label={'Motivo para desligar ' + what} value={reason} onChange={setReason} max={300} required={false} />
      </div>
      {parts && (
        <Field id={id + '-parte'} label="O que desligar">
          <select id={id + '-parte'} className={inputClass} value={part} onChange={(e) => setPart(e.target.value)}>
            {parts.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {shorten && (
        <TextInput id={id + '-encurtar'} label="Encurtar a validade para (opcional)" type="datetime-local" value={at} onChange={setAt} required={false} hint="Em branco, desliga agora. Nunca prolonga." />
      )}
      <button type="submit" className={dangerButton} disabled={action.busy} aria-busy={action.busy}>
        {at && !part ? 'Encurtar' : 'Desligar'}
      </button>
      <div className="w-full">
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        {action.message}
      </div>
    </form>
  );
}
