import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { errorAction, errorMessage } from '../lib/errors';
import { ERROR_ACTION_LABELS, helpMessage } from '../copy/comum/erros';
import { features } from '../config/features';
import { conciergeLink } from '../pages/cliente/concierge';

const actionClass = 'mt-2 inline-flex min-h-11 items-center rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-800 no-underline';

/** The one next step for an error (plan FD-04): try again, sign in, go back or talk to a person. Waiting has none. */
const ErrorAction: React.FC<{ error: unknown; onRetry?: () => void }> = ({ error, onRetry }) => {
  const navigate = useNavigate();
  const action = errorAction(error);
  if (action === 'retry' && onRetry) {
    return <button type="button" className={actionClass} onClick={onRetry}>{ERROR_ACTION_LABELS.retry}</button>;
  }
  if (action === 'signin') return <Link to="/entrar" className={actionClass}>{ERROR_ACTION_LABELS.signin}</Link>;
  if (action === 'back') {
    return <button type="button" className={actionClass} onClick={() => navigate(-1)}>{ERROR_ACTION_LABELS.back}</button>;
  }
  const number = features.conciergeWhatsApp;
  if (action === 'human' && number) {
    return (
      <a href={conciergeLink(number, helpMessage(errorMessage(error)))} target="_blank" rel="noopener noreferrer" className={actionClass}>
        {ERROR_ACTION_LABELS.human}
      </a>
    );
  }
  return null;
};

/**
 * Error sentence in pt-BR for anything thrown by a service; renders nothing without an error.
 * Pass `id` when the error belongs to a field, and point the field to it with aria-describedby.
 * `withAction` adds the error's one next step; `onRetry` is what "Tentar de novo" does (without it, no retry button).
 */
const ErrorAlert: React.FC<{ error: unknown; className?: string; id?: string; withAction?: boolean; onRetry?: () => void }> = ({
  error,
  className = '',
  id,
  withAction = false,
  onRetry,
}) => {
  if (!error) return null;
  const box = `flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg p-3 ${className}`;
  if (!withAction) {
    return (
      <p id={id} role="alert" className={box}>
        <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
        <span>{errorMessage(error)}</span>
      </p>
    );
  }
  return (
    <div id={id} role="alert" className={box}>
      <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <p>{errorMessage(error)}</p>
        <ErrorAction error={error} onRetry={onRetry} />
      </div>
    </div>
  );
};

export default ErrorAlert;
