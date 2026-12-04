import { useEffect, useState } from 'react';
import { formatCents } from '../../lib/money';
import { parseTstzRange } from '../../lib/tstzrange';
import { useAsync } from '../../lib/useAsync';
import { getOpenDisputeContext, getRecentDisputeStates, type AdminPaymentStatus } from '../../services/admin';
import { formatDateTime, formatPeriod } from './format';
import { BOOKING_FUNNEL_LABELS, PAYMENT_STATUS_LABELS } from './labels';
import { secondaryButton } from './styles';

async function loadHandoff(bookingId: string) {
  const dispute = await getOpenDisputeContext(bookingId);
  if (!dispute?.disputed_at) return null;
  const disputedAt = formatDateTime(dispute.disputed_at);
  if (!disputedAt) return null;

  const [latest, previous] = await getRecentDisputeStates(bookingId);
  if (latest?.to_status !== 'disputed' || Date.parse(latest.at) !== Date.parse(dispute.disputed_at)) return null;

  const paymentStatuses = dispute.payment_statuses ?? [];
  const paymentLabels = [...new Set(paymentStatuses)].map(status =>
    PAYMENT_STATUS_LABELS[status as AdminPaymentStatus] ?? 'Situação a conferir',
  );
  const previousAt = formatDateTime(previous?.at);
  const previousStatus = previous ? BOOKING_FUNNEL_LABELS[previous.to_status] : null;
  const reviewedAt = formatDateTime(new Date().toISOString());
  return [
    `Atendimento ${bookingId}`,
    `Consulta em ${reviewedAt} (horário de São Paulo)`,
    `Horário registrado — ${formatPeriod(parseTstzRange(dispute.period))}`,
    `Valor registrado do serviço — ${formatCents(dispute.price_cents)}`,
    `Pagamentos no app — ${paymentLabels.length ? paymentLabels.join(', ') : 'Nenhum registro associado na consulta'}`,
    previousStatus && previousAt ? `Evento anterior — ${previousStatus}, ${previousAt}` : 'Evento anterior — Histórico indisponível',
    `Evento atual — Em contestação desde ${disputedAt}`,
    'Fontes — Disputas abertas e eventos do atendimento no painel de administração.',
    'Encaminhamento — Revisar o caso com a equipe de suporte e conferir os pagamentos antes de decidir.',
  ].join('\n');
}

function HandoffDraft({ bookingId }: { bookingId: string }) {
  const draft = useAsync(() => loadHandoff(bookingId), bookingId, { keepDataOnError: false });
  const { reload } = draft;

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [reload]);

  return (
    <div className="space-y-2 text-sm">
      {draft.loading ? <p role="status">Consultando fontes do atendimento…</p> : (
        <>
          {draft.data && !draft.error ? (
            <label className="block space-y-1">
              <span className="font-semibold text-gray-800">Rascunho para atendimento humano</span>
              <textarea readOnly rows={9} value={draft.data} className="block w-full rounded-lg border border-gray-300 px-3 py-2" />
            </label>
          ) : (
            <p role="status">Contexto indisponível. Confira a situação do atendimento e os pagamentos no painel antes de encaminhar.</p>
          )}
          <button type="button" onClick={reload} className={secondaryButton}>Atualizar contexto</button>
        </>
      )}
    </div>
  );
}

export default function DisputeHandoff({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 space-y-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={secondaryButton}>
        {open ? 'Ocultar contexto' : 'Preparar encaminhamento'}
      </button>
      {open && <HandoffDraft bookingId={bookingId} />}
    </div>
  );
}
