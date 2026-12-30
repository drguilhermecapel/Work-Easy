import React, { useState } from 'react';
import { findOccupation } from '../../catalog';
import { useAsync } from '../../lib/useAsync';
import { getWorkerWaitlistSummary, setCareLineOpen, type SettingRow } from '../../services/admin';
import ErrorAlert from '../ErrorAlert';
import { formatDateTime } from './format';
import { primaryButton, secondaryButton } from './styles';
import { Badge, Card } from './ui';

// What is still to open: who waits to work, and whether the care line is listed in the menu.

const CareLine: React.FC<{ row: SettingRow | undefined; onSaved: () => void }> = ({ row, onSaved }) => {
  const open = row?.value === true;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const set = async (value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await setCareLineOpen(value);
      setConfirming(false);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <Badge className={open ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}>{open ? 'Aberta' : 'Fechada'}</Badge>
        {row?.updated_at && <span className="text-xs text-gray-500">Alterada em {formatDateTime(row.updated_at)}</span>}
      </div>
      <h3 className="font-bold text-gray-900">Linha Cuidado no menu</h3>
      <p className="text-sm text-gray-600 mt-1">
        Fechada, a linha Cuidado aparece no menu só para administradores e para quem já está nela (família com casa cadastrada, cuidador que
        recebeu oferta). As páginas continuam abrindo pelo link, que é como a operação convida uma família.
      </p>
      <p role="note" className="text-sm font-medium text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-3 mt-3">
        Abrir ao público depende de pessoa jurídica aberta, seguro de responsabilidade civil, parecer trabalhista e ao menos 3 famílias
        atendidas em modo concierge.
      </p>
      <ErrorAlert error={error} className="mt-3" />
      <div className="flex flex-wrap gap-2 mt-3">
        {open ? (
          <button type="button" className={secondaryButton} disabled={busy} onClick={() => set(false)}>
            Fechar a linha Cuidado
          </button>
        ) : confirming ? (
          <>
            <button type="button" className={primaryButton} disabled={busy} onClick={() => set(true)}>
              Confirmar: abrir para todas as contas
            </button>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => setConfirming(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className={secondaryButton} onClick={() => setConfirming(true)}>
            Abrir a linha Cuidado
          </button>
        )}
      </div>
    </Card>
  );
};

/** People who want to work in a service still to come (plan QT-02): what to open next. */
const WorkerWaitlist: React.FC = () => {
  const list = useAsync(getWorkerWaitlistSummary, 'worker-waitlist');
  return (
    <Card>
      <h3 className="font-bold text-gray-900">Querem trabalhar, na lista de espera</h3>
      <p className="text-sm text-gray-600 mt-1">Pessoas que fazem um serviço que ainda não abriu, por ocupação e lugar. Nenhum documento foi pedido a elas.</p>
      <ErrorAlert error={list.error} className="mt-3" />
      {list.data && list.data.length === 0 && <p className="text-sm text-gray-600 mt-3">Ninguém na lista ainda.</p>}
      {list.data && list.data.length > 0 && (
        <ul className="mt-3 max-h-72 overflow-y-auto space-y-1 text-sm text-gray-800">
          {list.data.map(row => (
            <li key={`${row.occupation_slug}:${row.neighborhood_name}`}>
              {findOccupation(row.occupation_slug)?.name ?? row.occupation_slug} · {row.neighborhood_name}: <strong>{row.waiting}</strong>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

const LaunchSettings: React.FC<{ rows: SettingRow[]; onSaved: () => void }> = ({ rows, onSaved }) => {
  return (
    <section aria-labelledby="cfg-lancamento" className="space-y-3">
      <h2 id="cfg-lancamento" className="text-lg font-bold text-gray-800">Lançamento</h2>
      <WorkerWaitlist />
      <CareLine row={rows.find(row => row.key === 'care_line_open')} onSaved={onSaved} />
    </section>
  );
};

export default LaunchSettings;
