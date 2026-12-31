import AsaasFinancialNotice from '../../AsaasFinancialNotice';
import { formatCents } from '../../../lib/money';
import { formatDateBR } from '../../../lib/timezone';
import { business, type InvoicePayment as Payment } from '../../../services/rideBusiness';
import { useAction } from '../safety/state';
import { hint, primary } from './shared';

const STATUS: Record<Payment['status'], string> = {
  statement_only: 'Demonstrativo sem cobrança vinculada',
  available: 'Cobrança contratada disponível',
  credit: 'Competência compensada, sem pagamento a emitir',
  ready: 'Pagamento ainda não emitido',
  unknown: 'Aguardando confirmação do processador',
  pending: 'Aguardando pagamento',
  settling: 'Pagamento em liquidação',
  paid: 'Pagamento recebido',
  refunded: 'Pagamento com devolução registrada',
  cancelled: 'Cobrança cancelada no processador',
  review: 'Cobrança em conferência pelo financeiro',
};

/** Never an automatic charge on page load. The manager opens the hosted Pix. */
export default function InvoicePayment({ id, payment, reload }: { id: string; payment: Payment; reload: () => void }) {
  const action = useAction(reload);
  const state = payment;
  const url = state.invoice_url;
  const safeUrl = url && /^https:\/\/(www|sandbox)\.asaas\.com\/i\/[A-Za-z0-9_-]+$/.test(url) ? url : null;
  const issue = state.status === 'available' || state.status === 'ready';
  return (
    <section aria-label="Pagamento da fatura" className="space-y-2 rounded-xl border border-gray-200 p-3">
      <h3 className="font-semibold">Pagamento da empresa</h3>
      {(issue || safeUrl || ['pending', 'settling', 'paid', 'refunded', 'cancelled', 'review'].includes(state.status)) && <AsaasFinancialNotice />}
      <p role="status">{STATUS[state.status]}</p>
      {state.amount_cents !== undefined && <p>Valor a pagar: <strong>{formatCents(state.amount_cents)}</strong></p>}
      {state.due_date && <p>Vencimento: {formatDateBR(state.due_date)}</p>}
      {(state.credit_used ?? 0) > 0 && <p>Crédito de competências anteriores aplicado: {formatCents(state.credit_used!)}</p>}
      {(state.credit_remaining ?? 0) > 0 && <p>Crédito para a próxima competência: {formatCents(state.credit_remaining!)}</p>}
      {(state.received_cents ?? 0) > 0 && <p>Recebido: {formatCents(state.received_cents!)}</p>}
      {(state.refunded_cents ?? 0) > 0 && <p>Devolvido pelo processador: {formatCents(state.refunded_cents!)}</p>}
      {state.status === 'statement_only' && <p className={hint}>Esta composição não tem contrato de cobrança pós-paga para todos os itens. O financeiro confere o custeio da empresa.</p>}
      {state.finance_review && <p className="font-semibold text-amber-900">Há uma devolução ou divergência em conferência neste contrato. Novas cobranças e vouchers ficam suspensos para evitar compensar o mesmo valor duas vezes.</p>}
      {state.status !== 'statement_only' && <p className={hint}>O complemento pessoal fica fora desta cobrança. Créditos são compensados uma vez, na ordem das competências.</p>}
      {state.status === 'unknown' && <p className={hint}>Atualize para recuperar a mesma cobrança. Nenhum segundo pagamento será emitido nesta tentativa.</p>}
      {state.can_prepare && state.status !== 'credit' && (
        <button type="button" className={primary} disabled={action.busy} onClick={() => void action.run('invoice-payment:' + id, async () => {
          const opened = await business.openInvoicePayment(id);
          if (opened.status === 'credit') return 'Crédito aplicado. Esta competência não exige pagamento.';
          const refreshed = await business.invoiceCheckout(id);
          return STATUS[refreshed.status];
        })}>{issue ? 'Preparar pagamento Pix da empresa' : 'Atualizar pagamento da empresa'}</button>
      )}
      {safeUrl && state.status === 'pending' && <a className="inline-block text-primary underline" href={safeUrl} target="_blank" rel="noopener noreferrer">Abrir Pix no Asaas</a>}
      {action.message}
    </section>
  );
}
