import React, { ReactNode } from 'react';
import { describeControl } from '../fieldA11y';
import FieldError from '../FieldError';
import { labelClass } from './classes';

/** Label + control + optional hint and error; `id` ties the label to the control, and the hint and the error are read with it. */
const Field: React.FC<{ id: string; label: string; hint?: string; error?: string | null; children: ReactNode; className?: string }> = ({
  id,
  label,
  hint,
  error,
  children,
  className = '',
}) => (
  <div className={className}>
    <label htmlFor={id} className={labelClass}>
      {label}
    </label>
    {describeControl(children, { hint: hint ? `${id}-dica` : undefined, error: error ? `${id}-erro` : undefined })}
    {hint && (
      <p id={`${id}-dica`} className="text-xs text-gray-500 mt-1">
        {hint}
      </p>
    )}
    {error && <FieldError id={`${id}-erro`}>{error}</FieldError>}
  </div>
);

export default Field;
