/* eslint-disable react-refresh/only-export-components -- labels, formatters and the small form parts of the ride payment panels: one module, shared by RideOrderPayments, RideOrderPaymentItem and RideOrderDesk */
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import ErrorAlert from '../ErrorAlert';
import { type Method } from '../../services/rideOrders';

export const methods: Record<Method, string> = { card: 'Cartão no Asaas', pix: 'Pix', cash: 'Dinheiro ao motorista' };
export const components = { fare: 'Tarifa do trecho', tip: 'Gorjeta voluntária', wait: 'Espera no embarque' };
export const states: Record<string, string> = {
  open: 'Em aberto',
  unknown: 'Em conciliação',
  pending: 'Aguardando pagamento',
  settling: 'Confirmado, aguardando liquidação',
  review: 'Em revisão',
  paid: 'Liquidado',
  cancelled: 'Cancelado',
  reserved: 'Reservado',
  failed: 'Falhou',
  reported: 'Aguardando sua confirmação',
  voided: 'Declaração corrigida',
  debited: 'Débito comprovado',
  released: 'Encerrada sem débito',
  contested: 'Contestado',
  confirmed: 'Confirmado',
  approved: 'Aprovada',
  declined: 'Recusada',
  settled: 'Resolvida',
  accepted: 'Aceito',
  expired: 'Expirado',
  revoked: 'Revogado',
};
export const button = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
export const input = 'block w-full rounded-lg border border-gray-300 px-3 py-2';
export const date = (instant: string) => new Date(instant).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
export const cents = (data: FormData, key: string) => {
  const value = String(data.get(key) ?? '')
    .trim()
    .replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value))
    throw new Error('Informe um valor em reais com até duas casas decimais.');
  return Number(value.split('.')[0]) * 100 + Number((value.split('.')[1] ?? '').padEnd(2, '0'));
};
export const field = (name: string, label: string, amount = false) => (
  <label className="block text-sm">
    {label}
    <input
      aria-label={label}
      className={input}
      name={name}
      required
      inputMode={amount ? 'decimal' : 'text'}
      maxLength={amount ? 12 : 500}
    />
  </label>
);

export function Action({
  label,
  done,
  children,
  submit,
  refresh,
}: {
  label: string;
  done?: string;
  children?: ReactNode;
  submit: (data: FormData, key: string) => Promise<unknown>;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget,
      data = new FormData(form),
      fingerprint = JSON.stringify(Array.from(data));
    if (!attempt.current || attempt.current.fingerprint !== fingerprint)
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await submit(data, attempt.current.key);
      attempt.current = null;
      form.reset();
      setNotice(done ?? '');
      refresh();
    } catch (e) {
      setError(e);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="space-y-2" onSubmit={(e) => void run(e)}>
      <fieldset disabled={busy} className="space-y-2">
        {children}
        <button className={button} type="submit">
          {busy ? 'Consultando…' : label}
        </button>
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      <ErrorAlert error={error} />
    </form>
  );
}
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="space-y-2 rounded-lg border border-gray-200 p-3">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      {children}
    </details>
  );
}
