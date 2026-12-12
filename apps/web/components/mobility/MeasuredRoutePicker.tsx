import { useRef, useState } from 'react';
import { rideRouteLabel, type MeasuredRoute } from '../../lib/rideRouteLabel';
import { secondaryButton } from '../ui/classes';

/**
 * The measured route of a leg: the chosen one by its points, and a closed list of the other measured
 * routes of the account to reuse one. Nothing is chosen for the person.
 */
export function MeasuredRoutePicker({
  routes,
  value,
  onChange,
  label,
  action = 'Usar um trajeto já medido',
  required = false,
  hint = '',
}: {
  routes: MeasuredRoute[];
  value: string;
  onChange: (id: string) => void;
  /** What the route is for, e.g. "Trajeto da ida". */
  label: string;
  /** Text of the button that opens the list. */
  action?: string;
  /** Without a required route the person may go back to quoting by region. */
  required?: boolean;
  /** Shown while a required route is missing. */
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = routes.find((route) => route.id === value);
  const toggle = useRef<HTMLButtonElement>(null);
  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    // The list closes with the button that had the focus: it returns to the button that opened the list.
    toggle.current?.focus();
  };
  return (
    <div className="space-y-2">
      {current ? (
        <p>
          {label}: <strong>{rideRouteLabel(current)}</strong>
        </p>
      ) : (
        required && hint && <p>{hint}</p>
      )}
      {routes.length > 0 && (
        <button ref={toggle} type="button" className={secondaryButton} aria-expanded={open} onClick={() => setOpen(!open)}>
          {action}
        </button>
      )}
      {open && (
        <ul aria-label={label} className="space-y-2">
          {routes.map((route) => (
            <li key={route.id}>
              <button type="button" className={secondaryButton} aria-pressed={route.id === value} onClick={() => pick(route.id)}>
                {rideRouteLabel(route)}
              </button>
            </li>
          ))}
          {!required && value && (
            <li>
              <button type="button" className="underline" onClick={() => pick('')}>
                Cotar sem trajeto medido
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
