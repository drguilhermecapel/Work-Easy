import { useState } from 'react';
import ErrorAlert from '../ErrorAlert';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { rideOrders, type Desk } from '../../services/rideOrders';
import { Action, Disclosure, cents, field, input, states } from './rideOrderParts';

export function Statement({ leg, operator, refresh }: { leg: string; operator: boolean; refresh: () => void }) {
  const [version, update] = useState(0);
  const { data, error } = useAsync(() => rideOrders.statement(leg), leg + version);
  if (!data) return <ErrorAlert error={error} />;
  const rows = [
    ['Bruto autorizado', data.gross],
    ['Recebido por todas as fontes', data.received],
    ['Benefícios líquidos', data.funded],
    ['Dinheiro confirmado ao motorista', data.cash_received],
    ['Devoluções', data.refunded],
    ['Comissão D14 líquida', data.commission],
    ['Tarifa do processador', data.processor],
    ['A receber dos pagadores', data.receivable],
    ['Split depositado', data.driver_paid],
    ['Split recuperado', data.driver_recovered],
    ['Saldo com o motorista', data.driver_balance],
  ] as const;
  return (
    <Disclosure title="Extrato conciliado do trecho">
      <dl>
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt>{label}</dt>
            <dd>{value == null ? 'Aguardando apuração' : formatCents(value)}</dd>
          </div>
        ))}
      </dl>
      {operator && data.has_cash && (data.driver_debt ?? 0) > 0 && (
        <Action
          label="Conciliar comissão recebida"
          refresh={() => {
            update((n) => n + 1);
            refresh();
          }}
          submit={(d, key) => rideOrders.commissionCash(leg, cents(d, 'amount'), String(d.get('reference')), key)}
        >
          {field('amount', 'Comissão recebida (R$)', true)}
          {field('reference', 'Referência bancária da comissão')}
        </Action>
      )}
      <button type="button" className="underline" onClick={() => update((n) => n + 1)}>
        Consultar extrato atualizado
      </button>
    </Disclosure>
  );
}

export function Issuer({ order, operator, refresh }: { order: string; operator: boolean; refresh: () => void }) {
  const [version, update] = useState(0);
  const { data, error } = useAsync(() => rideOrders.issuer(order), order + version);
  if (!data) return <ErrorAlert error={error} />;
  const changed = () => {
    update((n) => n + 1);
    refresh();
  };
  return (
    <Disclosure title="Contestação da operadora do cartão">
      <p>
        {states[data.status]}. {data.amount != null && <>Valor do débito {formatCents(data.amount)}.</>}
      </p>
      {operator && data.status === 'review' && (
        <Action
          label="Conciliar decisão final do emissor"
          refresh={changed}
          submit={(d) =>
            rideOrders.issuerDecision(
              order,
              d.get('outcome') === 'lost',
              cents(d, 'amount'),
              cents(d, 'extras'),
              String(d.get('reference')),
            )
          }
        >
          <label>
            Decisão final
            <select className={input} name="outcome">
              <option value="lost">Débito definitivo</option>
              <option value="won">Encerrada sem débito</option>
            </select>
          </label>
          {field('amount', 'Valor efetivamente debitado (R$)', true)}
          {field('extras', 'Adicionais incluídos no débito (R$)', true)}
          {field('reference', 'Extrato da decisão final do emissor')}
        </Action>
      )}
      {operator && data.status === 'debited' && (
        <Action
          label="Conciliar recuperação do split"
          refresh={changed}
          submit={(d, key) => rideOrders.issuerReturn(order, cents(d, 'amount'), String(d.get('reference')), key)}
        >
          <p>Split já recuperado {formatCents(data.returned ?? 0)}.</p>
          {field('amount', 'Valor devolvido pela carteira (R$)', true)}
          {field('reference', 'Comprovante independente de recuperação')}
        </Action>
      )}
    </Disclosure>
  );
}

export function Wallet({ wallet, refresh }: { wallet: NonNullable<Desk['wallet']>; refresh: () => void }) {
  const { data: terms, error } = useAsync(rideOrders.termsWallet, 'terms');
  const [amount, setAmount] = useState('');
  const [approved, setApproved] = useState<number | null>(null);
  return (
    <>
      <p>Saldo disponível {formatCents(wallet.available)}.</p>
      {wallet.review && (
        <p>
          Um pagamento está em revisão com o provedor. Enquanto a revisão não termina, nenhum valor pode ser sacado.
        </p>
      )}
      {!!wallet.disputed && (
        <p>
          Em revisão: {formatCents(wallet.disputed)}, fora desse saldo. É o que um passageiro pediu de volta ou não
          confirmou em dinheiro. Se a decisão for a seu favor, esse valor deixa de ser descontado do saldo.
        </p>
      )}
      <ErrorAlert error={error} />
      {terms && (
        <>
          <p>
            Prazo bancário: {terms.time}. Tarifa {formatCents(terms.fee)}. Limite {formatCents(terms.limit)}.
          </p>
          <Action
            label="Conferir valor líquido"
            refresh={() => {}}
            submit={async (d) => {
              const value = cents(d, 'amount');
              if (value <= terms.fee || value > Math.min(wallet.available, terms.limit))
                throw new Error('Confira o saldo disponível, a tarifa e o limite do saque.');
              setApproved(value);
            }}
          >
            <label>
              Valor bruto do saque (R$)
              <input
                required
                name="amount"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setApproved(null);
                }}
                inputMode="decimal"
                className={input}
              />
            </label>
          </Action>
          {approved != null && (
            <Action
              label="Confirmar saque para minha conta bancária"
              refresh={() => {
                setApproved(null);
                setAmount('');
                refresh();
              }}
              submit={async (_, key) => {
                const id = await rideOrders.withdraw(key, approved, terms.fee);
                await rideOrders.transfer(id);
              }}
            >
              <p>
                Bruto {formatCents(approved)} · tarifa {formatCents(terms.fee)} · líquido{' '}
                {formatCents(approved - terms.fee)} · prazo {terms.time}.
              </p>
            </Action>
          )}
        </>
      )}
      {wallet.withdrawals.map((w) => (
        <p key={w.id}>
          Saque {formatCents(w.gross)} · líquido {formatCents(w.gross - w.fee)} · {states[w.status] ?? w.status}
        </p>
      ))}
      {wallet.withdrawals
        .filter((w) => w.status === 'reserved' || w.status === 'unknown')
        .map((w) => (
          <Action
            key={w.id}
            label={'Consultar saque ' + w.id}
            refresh={refresh}
            submit={() => rideOrders.transfer(w.id)}
          />
        ))}
    </>
  );
}
