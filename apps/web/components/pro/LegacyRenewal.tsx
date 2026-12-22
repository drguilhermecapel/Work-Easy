import React, { useState } from 'react';
import { renovacao as t } from '../../copy/trabalho/ganhos';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { cancelPro, getMySubscription } from '../../services/proBilling';
import ErrorAlert from '../ErrorAlert';
import { Card, ConfirmButton, SectionTitle } from './ui';

// Existing renewals can still be stopped. This never creates or reactivates a subscription.
const LegacyRenewal: React.FC<{ providerId: string; version?: number }> = ({ providerId, version = 0 }) => {
  const subscription = useAsync(() => getMySubscription(providerId), `${providerId}:${version}`);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await cancelPro();
      setNotice(result.pro_until ? t.canceladaAte(formatDateBR(result.pro_until)) : t.cancelada);
      subscription.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  if (notice) return <p role="status" className="text-sm text-gray-700">{notice}</p>;
  const row = subscription.data;
  if (!row || row.status === 'canceled' || row.canceled_at) return <ErrorAlert error={subscription.error} />;
  return (
    <Card as="section">
      <SectionTitle id="renovacao-anterior">{t.titulo}</SectionTitle>
      {row.current_period_end && <p className="mb-3 text-sm">{t.vigente(formatDateBR(row.current_period_end))}</p>}
      <ConfirmButton label={t.cancelar} question={t.pergunta} confirmLabel={t.sim} disabled={busy} onConfirm={cancel} />
      <ErrorAlert error={error} />
    </Card>
  );
};

export default LegacyRenewal;
