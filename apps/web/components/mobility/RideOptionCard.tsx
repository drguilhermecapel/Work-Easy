import type { ReactElement } from 'react';
import Badge from '../ui/Badge';
import { secondaryButton } from '../ui/classes';

export interface RideOptionDetail {
  label: string;
  value: string;
}
/** The card as one choice of a radio group: the caller owns the group (fieldset or radiogroup) and the state. */
export interface RideOptionRadio {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  required?: boolean;
}
/** Without radio or action, the card only informs. As a static row with one action: a link when `href` is given, a button otherwise. */
export interface RideOptionAction {
  label: string;
  onClick?: () => void;
  href?: string;
}

interface Display {
  title: string;
  subtitle?: string;
  description?: string;
  /** A lucide icon element; it is decorative and hidden from assistive technology. */
  icon: ReactElement;
  /** Already formatted by the caller; null shows no price. */
  priceText: string | null;
  /** What the price is, for example "estimativa". */
  priceNote?: string;
  details?: RideOptionDetail[];
  badge?: string;
  disabled?: boolean;
  /** Why the option cannot be chosen; shown only while it is disabled. */
  disabledReason?: string;
}
type Props = Display & ({ radio: RideOptionRadio; action?: undefined } | { action: RideOptionAction; radio?: undefined } | { action?: undefined; radio?: undefined });

// The border of the chosen card follows the radio inside it.
const choice = 'has-checked:border-primary';
const shell = 'flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-3';

/**
 * One transport option: what it is, its price and its figures, as the caller states them. The card formats
 * and computes nothing, and knows no ride service: every text arrives ready.
 */
export function RideOptionCard(props: Props) {
  const { title, subtitle, description, icon, priceText, priceNote, details = [], badge, disabled = false, disabledReason, radio, action } = props;
  const dim = disabled ? ' text-gray-500' : '';
  const body = (
    <>
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-primary">
        {icon}
      </span>
      {/* The literal spaces keep the pieces apart in the accessible name of the radio. */}
      <span className="block min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{title}</span>
          {badge && <> <Badge className="bg-gray-100 text-gray-700">{badge}</Badge></>}
        </span>
        {subtitle && <span className="block text-sm"> {subtitle}</span>}
        {description && <span className="block text-sm"> {description}</span>}
        {priceText !== null && (
          <span className="block">
            {' '}
            <span className="font-semibold">{priceText}</span>
            {priceNote && <span className="text-sm"> {priceNote}</span>}
          </span>
        )}
        {details.length > 0 && (
          <span className="flex flex-wrap gap-x-4 text-sm">
            {details.map((detail) => (
              <span key={detail.label}>
                {' '}
                {detail.label}: <span className="font-medium">{detail.value}</span>
              </span>
            ))}
          </span>
        )}
        {disabled && disabledReason && <span className="block text-sm font-medium"> {disabledReason}</span>}
      </span>
    </>
  );
  if (radio)
    return (
      <label className={`${shell} ${choice}${dim}${disabled ? '' : ' cursor-pointer'}`}>
        <input
          type="radio"
          className="mt-1 shrink-0"
          name={radio.name}
          value={radio.value}
          required={radio.required}
          checked={radio.checked}
          disabled={disabled}
          onChange={radio.onChange}
        />
        {body}
      </label>
    );
  return (
    <div className={`${shell} flex-wrap${dim}`}>
      {body}
      {!action ? null : action.href && !disabled ? (
        <a className={secondaryButton} href={action.href} onClick={action.onClick}>
          {action.label}
        </a>
      ) : (
        <button type="button" className={secondaryButton + ' ride-option-action'} disabled={disabled} onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
