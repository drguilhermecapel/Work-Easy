import { useState } from 'react';
import ErrorAlert from '../ErrorAlert';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { rideOrders, type Method } from '../../services/rideOrders';
import { Action, Disclosure, cents, date, field, input, methods, states } from './rideOrderParts';
import { PaymentItem } from './RideOrderPaymentItem';
import { Statement, Wallet } from './RideOrderDesk';

export function QuotePaymentRules({ quote }: { quote: string }) {
  const [open, setOpen] = useState(false);
  const result = useAsync(() => (open ? rideOrders.terms(quote) : Promise.resolve([])), quote + open);
  return (
    <div className="text-sm">
      <button type="button" className="underline" aria-expanded={open} onClick={() => setOpen(!open)}>
        Ver composição e regras do meu preço
      </button>
      {open && (
        <>
          <ErrorAlert error={result.error} />
          {result.data?.map((t) => (
            <p key={t.seq}>
              Trecho {t.seq} · limite {formatCents(t.maximum_cents)} · adicionais {formatCents(t.extras_cents)}.
              {t.rule && (
                <>
                  {' '}
                  Base {formatCents(t.rule.base_cents)}, multiplicador{' '}
                  {(t.rule.multiplier_bps / 10000).toLocaleString('pt-BR')}×. Espera após{' '}
                  {t.rule.free_wait_minutes} min, {formatCents(t.rule.wait_cents_per_minute)}/min mediante aceite.
                  Ausência: {t.rule.absence_policy}
                </>
              )}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

export function RideOrderPayments({
  legId,
  mode = 'leg',
  completed = false,
}: {
  legId?: string;
  mode?: 'leg' | 'inbox' | 'driver' | 'driver-leg' | 'admin';
  completed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const { data, error, reload, loading } = useAsync(
    () => (open ? rideOrders.desk(legId ?? null) : Promise.resolve(null)),
    String(legId) + open,
  );
  const title =
    mode === 'driver'
      ? 'Carteira do motorista'
      : mode === 'inbox'
        ? 'Divisão de tarifa e meus comprovantes'
        : mode === 'admin'
          ? 'Ordens e devoluções do trecho'
          : 'Formas de pagamento do trecho';
  const available = data?.methods.filter((m): m is Method => m === 'pix' || m === 'card' || m === 'cash') ?? [];
  return (
    <section className="space-y-2 text-sm">
      <button
        type="button"
        className="font-semibold underline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title}
      </button>
      {open && (
        <>
          <ErrorAlert error={error} />
          {loading && <p>Consultando…</p>}
          {data && (
            <div className="space-y-3">
              {data.environment === 'simulation' && (
                <p className="text-amber-900">Ensaio financeiro com valores fictícios.</p>
              )}
              {legId && data.can_open && !data.has_plan && available.length > 0 && (
                <Action
                  label="Confirmar forma de pagamento"
                  refresh={reload}
                  submit={(d) => rideOrders.open(legId, String(d.get('method')) as Method)}
                >
                  <label>
                    Forma de pagamento
                    <select name="method" className={input}>
                      {available.map((m) => (
                        <option key={m} value={m}>
                          {methods[m]}
                        </option>
                      ))}
                    </select>
                  </label>
                </Action>
              )}
              {mode === 'inbox' && (
                <Action
                  label="Gerar meu código para receber convite"
                  refresh={reload}
                  submit={async () => setCode(await rideOrders.code())}
                />
              )}
              {code && (
                <p>
                  Código válido por 15 minutos: <code>{code}</code>
                </p>
              )}
              {data.invites.map((i) => (
                <div key={i.id}>
                  <p>
                    {i.incoming ? 'Convite recebido' : 'Convite enviado'} · {formatCents(i.cents)} ·{' '}
                    {states[i.status] ?? i.status} · até {date(i.expires)}
                  </p>
                  {i.incoming && i.status === 'pending' && (
                    <div className="flex gap-2">
                      <Action
                        label="Aceitar minha parte"
                        refresh={reload}
                        submit={() => rideOrders.answer(i.id, true)}
                      />
                      <Action
                        label="Recusar divisão"
                        refresh={reload}
                        submit={() => rideOrders.answer(i.id, false)}
                      />
                    </div>
                  )}
                </div>
              ))}
              {mode !== 'driver' &&
                data.orders.map((o) => <PaymentItem key={o.id} o={o} desk={data} refresh={reload} />)}
              {legId && completed && data.has_plan && available.some((m) => m !== 'cash') && (
                <>
                  {data.methods.includes('tips') && !data.orders.some((o) => o.component === 'tip') && (
                    <Disclosure title="Oferecer gorjeta ao motorista">
                      <Action
                        label="Autorizar gorjeta integral"
                        refresh={reload}
                        submit={(d, key) =>
                          rideOrders.add(
                            legId,
                            'tip',
                            cents(d, 'amount'),
                            available.includes('pix') ? 'pix' : 'card',
                            key,
                          )
                        }
                      >
                        {field('amount', 'Gorjeta (R$)', true)}
                      </Action>
                    </Disclosure>
                  )}
                  {data.wait && data.wait.cents > 0 && !data.orders.some((o) => o.component === 'wait') && (
                    <Action
                      label={'Autorizar espera adicional de ' + formatCents(data.wait.cents)}
                      refresh={reload}
                      submit={(_, key) =>
                        rideOrders.add(
                          legId,
                          'wait',
                          data.wait!.cents,
                          available.includes('pix') ? 'pix' : 'card',
                          key,
                        )
                      }
                    >
                      <p>Espera medida: {data.wait.minutes} min.</p>
                    </Action>
                  )}
                </>
              )}
              {mode === 'driver' && data.wallet && <Wallet wallet={data.wallet} refresh={reload} />}
              {legId && (mode === 'admin' || mode === 'driver-leg') && data.has_plan && (
                <Statement leg={legId} operator={data.operator} refresh={reload} />
              )}
              {((mode === 'driver' && !data.wallet) ||
                (mode === 'leg' && !data.has_plan && !available.length)) && (
                <p>Nenhuma opção adicional habilitada para esta operação.</p>
              )}
              <button className="underline" onClick={reload}>
                Atualizar informações financeiras
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
