import { useState } from 'react';
import ErrorAlert from '../ErrorAlert';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { rideOrders, type Desk, type Order, type OrderReceipt } from '../../services/rideOrders';
import { Action, Disclosure, cents, components, date, field, input, methods, states } from './rideOrderParts';
import { Issuer } from './RideOrderDesk';

function Receipt({ order }: { order: string }) {
  const [open, setOpen] = useState(false);
  const { data, error } = useAsync<OrderReceipt | null>(
    () => (open ? rideOrders.receipt(order) : Promise.resolve(null)),
    order + open,
  );
  return (
    <div>
      <button className="underline" aria-expanded={open} onClick={() => setOpen(!open)}>
        Comprovante e versões
      </button>
      <ErrorAlert error={error} />
      {open && data?.beneficiary && <p className="text-sm text-gray-700">
        Beneficiário da parcela: {data.beneficiary === 'fleet' ? 'frota' : 'motorista'}.
      </p>}
      {open && data && (
        <ol aria-label="Versões do comprovante gerencial" className="space-y-2">
          {data.versions.map((v) => (
            <li key={v.revision} className="border-l-2 pl-3">
              {date(v.at)} · {states[v.status] ?? v.status} · {methods[v.method]}
              <br />
              Total {formatCents(v.total)}, adicionais {formatCents(v.extras)}, comissão{' '}
              {formatCents(v.commission)}. Recebido {formatCents(v.received)} · devolvido {formatCents(v.refunded)}
              .
              {v.deposited != null && (
                <>
                  {' '}
                  Depositado {formatCents(v.deposited)}, recuperado {formatCents(v.recovered ?? 0)}.
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function PaymentItem({ o, desk, refresh }: { o: Order; desk: Desk; refresh: () => void }) {
  const invoice =
    o.invoice &&
    (desk.environment === 'simulation'
      ? /^https:\/\/sandbox\.asaas\.com\/i\/[\w-]+$/
      : /^https:\/\/www\.asaas\.com\/i\/[\w-]+$/
    ).test(o.invoice)
      ? o.invoice
      : null;
  const remaining = o.received - o.refunded;
  return (
    <article className="space-y-2 border-t pt-3">
      <h4 className="font-semibold">
        {components[o.component]} · {formatCents(o.total)}
      </h4>
      <p>
        {methods[o.method]} · {states[o.status] ?? o.status}. Recebido {formatCents(o.received)} · devolvido{' '}
        {formatCents(o.refunded)}.
        {o.benefit > 0 && (
          <>
            {' '}
            Benefício {formatCents(o.benefit)}, restaurado {formatCents(o.benefit_returned)}.
          </>
        )}
      </p>
      {o.mine && o.method !== 'cash' && o.status !== 'cancelled' && (
        <Action
          label={o.status === 'open' ? 'Emitir fatura no Asaas' : 'Consultar fatura no Asaas'}
          refresh={refresh}
          submit={() => rideOrders.checkout(o.id)}
        />
      )}
      {o.mine && invoice && o.status === 'pending' && (
        <a className="underline" href={invoice} target="_blank" rel="noopener noreferrer">
          Abrir fatura hospedada no Asaas
        </a>
      )}
      {o.can_invite && (
        <Disclosure title="Convidar outra pessoa para dividir">
          <Action
            label="Enviar convite de divisão"
            refresh={refresh}
            submit={(d, key) => rideOrders.invite(o.id, String(d.get('code')).trim(), cents(d, 'amount'), key)}
          >
            {field('code', 'Código fornecido pela outra pessoa')}
            {field('amount', 'Parte a convidar (R$)', true)}
          </Action>
        </Disclosure>
      )}
      {o.mine &&
        o.status === 'open' &&
        o.component === 'fare' &&
        o.method !== 'cash' &&
        desk.benefits.length > 0 &&
        !o.received && (
          <Disclosure title="Aplicar benefício">
            <Action
              label="Usar este valor"
              refresh={refresh}
              submit={(d) => rideOrders.benefit(o.id, String(d.get('benefit')), cents(d, 'amount'))}
            >
              <label>
                Saldo disponível
                <select className={input} name="benefit">
                  {desk.benefits.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.source === 'promotion'
                        ? 'Promoção'
                        : b.source === 'corporate'
                          ? 'Empresa'
                          : b.source === 'remediation'
                            ? 'Reparação'
                            : 'Crédito'}{' '}
                      · {formatCents(b.available)} · válido até {date(b.until)}
                    </option>
                  ))}
                </select>
              </label>
              {field('amount', 'Valor do benefício (R$)', true)}
            </Action>
          </Disclosure>
        )}
      {o.can_report_cash && !o.receipts.some((r) => ['reported', 'contested'].includes(r.status)) && (
        <Action
          label="Declarar recebimento em dinheiro"
          refresh={refresh}
          submit={(d, key) => rideOrders.report(o.id, cents(d, 'tendered'), cents(d, 'change'), key)}
        >
          {field('tendered', 'Dinheiro entregue (R$)', true)}
          {field('change', 'Troco devolvido (R$)', true)}
        </Action>
      )}
      {o.receipts.map((r) => (
        <div key={r.id}>
          <p>
            Entregue {formatCents(r.tendered)} · troco {formatCents(r.change)} · {states[r.status]}
          </p>
          {desk.operator && r.status === 'contested' && (
            <Action
              label="Encerrar declaração contestada"
              refresh={refresh}
              submit={(d) => rideOrders.voidCash(r.id, String(d.get('reference')))}
            >
              {field('reference', 'Protocolo da conferência do numerário')}
            </Action>
          )}
          {o.mine && r.status === 'reported' && (
            <div className="flex flex-wrap gap-2">
              <Action
                label="Confirmar dinheiro e troco"
                refresh={refresh}
                submit={() => rideOrders.confirm(r.id, true)}
              />
              <Action
                label="Contestar valor informado"
                refresh={refresh}
                submit={() => rideOrders.confirm(r.id, false)}
              />
            </div>
          )}
        </div>
      ))}
      {o.mine && o.method === 'cash' && o.status === 'open' && o.received > 0 && (
        <Action
          label={'Pagar saldo de ' + formatCents(o.total - o.received) + ' por Pix'}
          refresh={refresh}
          submit={() => rideOrders.balancePix(o.id)}
        />
      )}
      {o.mine && remaining > 0 && !o.cases.some((c) => ['open', 'approved'].includes(c.status)) && (
        <Disclosure title="Pedir revisão ou devolução">
          <Action
            label="Abrir protocolo financeiro"
            refresh={refresh}
            submit={(d, key) => rideOrders.review(o.id, cents(d, 'amount'), String(d.get('reason')), key)}
          >
            {field('amount', 'Valor contestado (R$)', true)}
            {field('reason', 'Motivo do pedido')}
          </Action>
        </Disclosure>
      )}
      {o.cases.map((c) => (
        <div key={c.id} className="space-y-1">
          <p>
            Protocolo {c.id} · {formatCents(c.amount)} · {states[c.status] ?? c.status}. {c.decision}
          </p>
          {desk.operator && c.status === 'open' && (
            <Action
              label="Registrar decisão"
              refresh={refresh}
              submit={(d) => rideOrders.decide(c.id, d.get('decision') === 'approve', String(d.get('reason')))}
            >
              <p>{c.reason}</p>
              <label>
                Decisão
                <select className={input} name="decision">
                  <option value="approve">Aprovar</option>
                  <option value="decline">Recusar</option>
                </select>
              </label>
              {field('reason', 'Fundamentação')}
            </Action>
          )}
          {desk.operator && c.status === 'approved' && o.method !== 'cash' && o.received > o.benefit && (
            <Action
              label="Solicitar ou conciliar estorno no Asaas"
              refresh={refresh}
              submit={(d) => rideOrders.sendRefund(c.id, cents(d, 'extras'), String(d.get('reference')))}
            >
              {field('extras', 'Adicionais a devolver no Asaas (R$)', true)}
              {field('reference', 'Evidência da repartição do estorno')}
            </Action>
          )}
          {desk.operator && c.status === 'approved' && o.method !== 'cash' && o.received > o.benefit && (
            <Disclosure title="Estorno no Asaas falhou em definitivo">
              <Action
                label="Anular tentativa de estorno"
                done={
                  'Tentativa anulada. ' +
                  (o.benefit > 0
                    ? 'Restitua este protocolo pelo benefício original'
                    : 'Esta ordem não tem benefício: retire a aprovação do protocolo') +
                  ', ou solicite novo estorno se a tentativa não chegou ao Asaas.'
                }
                refresh={refresh}
                submit={(d) => rideOrders.voidRefund(c.id, String(d.get('reference')))}
              >
                <p>
                  Anule somente com prova de que o Asaas não fará este estorno. Se a devolução já foi feita no
                  painel do Asaas, aceite a devolução do provedor em vez de anular. O protocolo segue aprovado.
                </p>
                {field('reference', 'Comprovante da falha do estorno no Asaas')}
              </Action>
            </Disclosure>
          )}
          {desk.operator && c.status === 'approved' && (
            <Disclosure title="Retirar a aprovação deste protocolo">
              <Action
                label="Recusar protocolo aprovado"
                refresh={refresh}
                submit={(d) => rideOrders.decide(c.id, false, String(d.get('reason')))}
              >
                <p>
                  Aceito enquanto nenhum estorno deste protocolo estiver em andamento no Asaas. Use quando nenhuma
                  fonte puder restituir o valor, ou quando a devolução foi feita por outro valor direto no Asaas.
                </p>
                {field('reason', 'Motivo da retirada da aprovação')}
              </Action>
            </Disclosure>
          )}
          {desk.operator && c.status === 'approved' && (o.benefit > 0 || o.method === 'cash') && (
            <Action
              label="Conciliar restituição documentada"
              refresh={refresh}
              submit={(d) =>
                rideOrders.resolve(
                  c.id,
                  d.get('source') === 'cash' ? 'cash' : 'benefit',
                  cents(d, 'extras'),
                  String(d.get('reference')),
                )
              }
            >
              <label>
                Origem
                <select className={input} name="source">
                  {o.benefit > 0 && <option value="benefit">Benefício original</option>}
                  {o.receipts.length > 0 && <option value="cash">Dinheiro devolvido ao pagador</option>}
                </select>
              </label>
              {field('extras', 'Adicionais restituídos (R$)', true)}
              {field('reference', 'Referência do comprovante')}
            </Action>
          )}
        </div>
      ))}
      {desk.operator && o.benefit > o.benefit_returned && o.status === 'paid' && (
        <Disclosure title="Repasse financiado pelo benefício">
          <Action
            label="Conciliar repasse comprovado"
            refresh={refresh}
            submit={(d, key) =>
              rideOrders.fundingPayout(o.id, cents(d, 'amount'), String(d.get('reference')), key)
            }
          >
            {field('amount', 'Repasse do financiador (R$)', true)}
            {field('reference', 'Comprovante bancário do repasse')}
          </Action>
        </Disclosure>
      )}
      {desk.operator && o.status === 'review' && o.method !== 'cash' && (
        <Disclosure title="Devolução feita direto no Asaas">
          <Action
            label="Aceitar devolução do provedor"
            done="Devolução vinculada a um protocolo aprovado e cobrança reconsultada no Asaas."
            refresh={refresh}
            submit={async (d) => {
              const extras = cents(d, 'extras');
              const reference = String(d.get('reference'));
              const id = await rideOrders.acceptProviderRefund(o.id, cents(d, 'cumulative'), extras, reference);
              // The same extras and reference only re-read the charge, which books the accepted refund now.
              await rideOrders.sendRefund(id, extras, reference);
            }}
          >
            <p>
              O aceite vincula a devolução a um protocolo e reconsulta a cobrança para lançar. Se a consulta
              falhar, envie de novo com os mesmos dados. Com protocolo pendente de outro valor, decida ou retire a
              aprovação dele antes.
            </p>
            {field('cumulative', 'Total já devolvido no Asaas (R$)', true)}
            {field('extras', 'Adicionais incluídos na devolução (R$)', true)}
            {field('reference', 'Extrato do Asaas com a devolução')}
          </Action>
        </Disclosure>
      )}
      {o.method === 'card' && (o.status === 'review' || o.refunded > 0) && (
        <Issuer order={o.id} operator={desk.operator} refresh={refresh} />
      )}
      <Receipt order={o.id} />
    </article>
  );
}
