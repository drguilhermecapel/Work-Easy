import React, { useState } from 'react';
import { findOccupation } from '../../catalog';
import { ganhos } from '../../copy/trabalho/ganhos';
import { formatDateBR } from '../../lib/timezone';
import { externalLinkProps } from '../../platform/external';
import { acceptServiceCommission, type ServiceCommissionOption } from '../../services/serviceCommission';
import ErrorAlert from '../ErrorAlert';
import { ConfirmButton } from './ui';

const t = ganhos.condicoes;

/** The commission of each occupation: what was accepted, and the acceptance itself (D14). */
const CommissionTerms: React.FC<{ options: readonly ServiceCommissionOption[]; onAccepted: () => void }> = ({ options, onAccepted }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const accept = async (option: ServiceCommissionOption) => {
    setBusy(true);
    setError(null);
    try {
      await acceptServiceCommission(option);
      onAccepted();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 text-base text-gray-700">
      {options.map(option => (
        <div key={`${option.occupation_slug}:${option.version}`} className="space-y-2">
          <h3 className="font-semibold text-gray-800">{findOccupation(option.occupation_slug)?.name ?? option.occupation_slug}</h3>
          {!option.charging_enabled && <p>{t.desativada}</p>}
          <a className="inline-flex min-h-11 items-center text-primary underline" {...externalLinkProps(option.terms_reference)}>{t.ler(option.version)}</a>
          {option.accepted_at && option.applies_from ? (
            <p>{t.aceita(formatDateBR(option.applies_from))}</p>
          ) : (
            option.charging_enabled && <ConfirmButton label={t.revisar} question={t.pergunta} confirmLabel={t.sim} disabled={busy} onConfirm={() => accept(option)} />
          )}
        </div>
      ))}
      <ErrorAlert error={error} />
    </div>
  );
};

export default CommissionTerms;
