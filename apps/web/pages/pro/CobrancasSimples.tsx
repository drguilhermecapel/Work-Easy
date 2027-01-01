import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import AccountNotice from '../../components/pro/AccountNotice';
import BeforeApproval from '../../components/pro/BeforeApproval';
import ChargeLinks from '../../components/pro/ChargeLinks';
import AsaasFinancialNotice from '../../components/AsaasFinancialNotice';
import { fieldLook } from '../../components/pro/fieldLook';
import FocusedStatus from '../../components/ui/FocusedStatus';
import { PAYMENT_STATUS_STYLES } from '../../components/pro/labels';
import MoreOptions from '../../components/pro/MoreOptions';
import { useProvider } from '../../components/pro/proContext';
import { exportPayments, INVOICEABLE, keptCharge, loadCharges, METHODS, NEW_CLIENT, PAID, useCharge, type ChargesData } from '../../components/pro/useCharge';
import { useFormFocus } from '../../components/ui/useFormFocus';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import { cardClassRoomy, linkClass, simpleInput, simpleSecondaryButton } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import Field from '../../components/ui/Field';
import LinkButton from '../../components/ui/LinkButton';
import Select from '../../components/ui/Select';
import { simpleScope } from '../../components/ui/simpleScope';
import { cobrancas as t } from '../../copy/trabalho/cobrancas';
import { ganhos } from '../../copy/trabalho/ganhos';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { externalLinkProps } from '../../platform/external';
import type { PaymentMethod, PaymentRow } from '../../services/charges';
import { formatPeriodBR } from '../../services/proFormat';
import { NFSE_ISSUER_URL } from '../../services/proNfse';
import type { ProviderRow } from '../../services/types';

const heading = 'text-lg font-bold text-gray-800';

/** What can be charged: `label` is who and what in few words, for the list. The jobs nearest to today come first. */
const itemsOf = ({ bookings, quotes, today }: ChargesData) => {
  const away = (at: Date) => Math.abs(at.getTime() - Date.parse(today));
  return [
    ...[...bookings]
      .sort((a, b) => away(a.period.start) - away(b.period.start))
      .map(({ id, clientName, price_cents, period, occupation_slug }) => ({
        id,
        value: `booking:${id}`,
        label: `${clientName ?? ganhos.cliente}, ${formatDateBR(period.start.toISOString())}`,
        cents: price_cents,
        what: `${findOccupation(occupation_slug)?.name ?? occupation_slug}, ${formatPeriodBR(period)}`,
      })),
    ...quotes.map(({ id, client_name, total_cents, title }) => ({ id, value: `quote:${id}`, label: `${client_name ?? ganhos.cliente}, ${title}`, cents: total_cents, what: title })),
  ];
};

/** The last day passed without a payment: the item can be charged again as if it had never been. */
const isLate = (payment: PaymentRow, today: string) => payment.due_date !== null && payment.due_date < today;

interface FormProps {
  providerId: string;
  data: ChargesData;
  initialTarget: string;
  /** Opened by a tap on "Fazer outra cobrança", and not with the page. */
  again: boolean;
  onAgain: () => void;
  onCreated: () => void;
}

const ChargeForm: React.FC<FormProps> = ({ providerId, data, initialTarget, again, onAgain, onCreated }) => {
  const items = itemsOf(data);
  // A charge the client has not paid yet can be made again, to pay in another way, but it is not what is left to do
  const waiting = new Set(data.payments.filter(item => item.status === 'pending' && !isLate(item, data.today)).map(item => item.booking_id ?? item.quote_id));
  const left = items.filter(item => !waiting.has(item.id));
  const known = items.some(item => item.value === initialTarget);
  // With a single thing left to charge there is nothing to choose, unless the person came to charge something else:
  // then it was paid in the meantime, or changed, and another client must not be charged in its place
  const ready = known ? initialTarget : !initialTarget && left.length === 1 ? left[0].value : '';
  const paid = !known && data.payments.some(item => PAID.includes(item.status) && initialTarget.endsWith(`:${item.booking_id ?? item.quote_id}`));
  // Chosen before leaving in the middle: it goes on, unless the person came for something else or it was charged since
  const [kept] = useState(() => {
    const before = again ? null : keptCharge(providerId, data);
    const same = before && (initialTarget ? before.target === initialTarget : left.some(item => item.value === before.target));
    return same ? before : null;
  });
  const charge = useCharge({
    data,
    initialTarget: ready,
    keeps: true,
    kept,
    problems: t.problemas,
    namedPays: true,
    onCreated,
  });
  const { client, result } = charge;
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useFormFocus(form, false, charge.attempts);
  useEffect(() => {
    if (again) title.current?.focus();
  }, [again]);

  if (result) {
    return (
      <>
        <FocusedStatus>
          <p className="font-semibold">{result.reused ? t.jaExistia : t.pronta(formatCents(result.amount_cents))}</p>
          <p>{t.mande}</p>
        </FocusedStatus>
        {result.method === 'credit_card' && <p className="text-base text-gray-700">{t.cartao}</p>}
        <ChargeLinks amountCents={result.amount_cents} invoiceUrl={result.invoice_url} pixPayload={result.pix?.payload ?? null} pixQrCode={result.pix?.qr_code_base64 ?? null} />
        {left.some(item => item.value !== charge.target) && <LinkButton onClick={onAgain}>{t.outra}</LinkButton>}
      </>
    );
  }

  const chosen = items.find(item => item.value === charge.target);
  // What the person cannot solve in this form: the document of a client with an account is not theirs to fill in (the
  // database refuses it), and a quote without a name needs somebody from a list that is still empty
  const stop = client?.client_id && !client.cpf_cnpj
    ? { why: t.semCpf, to: '/sac', go: ganhos.conta.falar }
    : chosen && !charge.linkedId && charge.newName === null && charge.clients.length === 0
      ? { why: t.semNome, to: '/pro/clientes', go: t.verClientes }
      : null;
  const payerField = (
    <Select
      label={t.quemPaga}
      options={[
        ...(charge.newName === null ? [] : [{ value: NEW_CLIENT, label: t.clienteNovo(charge.newName) }]),
        ...charge.clients.map(item => ({ value: item.id, label: item.name })),
      ]}
      value={charge.payerId}
      onChange={charge.pickPayer}
      error={charge.problemOf('cob-cliente')}
    />
  );
  const documentField = (
    <Field
      id="cob-documento"
      label={charge.needsDocument ? t.cpf : t.trocarCpf}
      hint={charge.needsDocument ? t.cpfDica : t.trocarCpfDica}
      error={charge.problemOf('cob-documento')}
    >
      <input
        id="cob-documento"
        className={fieldLook(charge.problemOf('cob-documento'))}
        inputMode="numeric"
        autoComplete="off"
        value={charge.cpfCnpj}
        onChange={e => charge.writeDocument(e.target.value)}
      />
    </Field>
  );
  return (
    <form ref={form} onSubmit={event => void charge.submit(event)} noValidate aria-labelledby="cob-nova" className={`${cardClassRoomy} scroll-mt-20 space-y-5`}>
      <h2 ref={title} id="cob-nova" tabIndex={-1} className={heading}>{t.nova}</h2>
      <AsaasFinancialNotice />
      {paid && <FocusedStatus>{t.jaPago}</FocusedStatus>}
      {(items.length > 1 || !ready) && (
        <Select label={t.oQue} options={items} value={charge.target} onChange={charge.pick} error={charge.problemOf('cob-alvo')} />
      )}
      {chosen && (
        <div className="text-base text-gray-700 break-words">
          <p className="font-semibold text-gray-800">{t.vaiCobrar(formatCents(chosen.cents), client?.name ?? charge.newName ?? undefined)}</p>
          <p>{chosen.what}</p>
        </div>
      )}
      {chosen && !charge.linkedId && !charge.suggested && !stop && payerField}
      {charge.chosenId && charge.needsDocument && !stop && documentField}
      <ErrorAlert error={charge.error} />
      {stop ? (
        <>
          <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{stop.why}</p>
          <Link to={stop.to} className={simpleSecondaryButton}>{stop.go}</Link>
        </>
      ) : (
        <>
          <Button type="submit" variant="simple" disabled={charge.busy}>{charge.busy ? t.fazendo : t.fazer}</Button>
          <p className="text-base text-gray-600">{t.tarifa}</p>
          {/* What was chosen before and goes with the charge is never out of sight */}
          <MoreOptions open={Boolean(kept && (kept.dueDate || kept.method !== 'pix'))}>
            {chosen && charge.suggested && payerField}
            <Chips
              legend={t.forma}
              options={METHODS.map(item => ({ value: item, label: t.formas[item] }))}
              value={charge.method}
              onChange={value => charge.setMethod(value as PaymentMethod)}
            />
            <Field id="cob-vencimento" label={t.ate} hint={t.ateDica}>
              <input id="cob-vencimento" type="date" min={data.today} className={simpleInput} value={charge.dueDate} onChange={e => charge.setDueDate(e.target.value)} />
            </Field>
            {charge.chosenId && !charge.needsDocument && !client?.client_id && documentField}
          </MoreOptions>
        </>
      )}
    </form>
  );
};

/** Paid and still not in the account is blue, as in "Ganhos". */
const lookOf = (status: PaymentRow['status']) => PAYMENT_STATUS_STYLES[status === 'confirmed' ? 'held' : status];

const PaymentItem: React.FC<{ payment: PaymentRow; who: string; today: string }> = ({ payment, who, today }) => {
  const { status, platform_fee_cents: fee, amount_cents: amount } = payment;
  const pending = status === 'pending';
  return (
    <li className={`${cardClassRoomy} space-y-1 text-base text-gray-700`}>
      <h3 className="font-semibold text-gray-800 break-words">{who}</h3>
      <p className="text-xl font-bold text-gray-900">{formatCents(amount)}</p>
      {fee > 0 && (pending || PAID.includes(status)) && <p>{ganhos.comissao(formatCents(fee))} {ganhos.recebe(formatCents(amount - fee))}.</p>}
      <p>{payment.method !== 'undefined' && `${t.formas[payment.method]}. `}{t.feitaEm(formatDateBR(payment.created_at))}</p>
      {pending && payment.due_date && <p>{(isLate(payment, today) ? t.prazoPassou : t.podePagarAte)(formatDateBR(payment.due_date))}</p>}
      <p className="pt-1"><span className={`inline-block rounded-2xl px-3 py-1 font-semibold ${lookOf(status)}`}>{t.situacao[status]}</span></p>
      {pending && (payment.pix_payload || payment.invoice_url) && (
        <MoreOptions label={t.mandarDeNovo}>
          <ChargeLinks amountCents={amount} invoiceUrl={payment.invoice_url} pixPayload={payment.pix_payload} pixQrCode={payment.pix_qr_code} />
        </MoreOptions>
      )}
    </li>
  );
};

const Charges: React.FC<{ provider: ProviderRow }> = ({ provider }) => {
  const [params] = useSearchParams();
  const { data, error, reload } = useAsync(() => loadCharges(provider.id), provider.id);
  // How many times the form was opened again: each one starts empty
  const [round, setRound] = useState(0);
  if (!data) return error ? <ErrorAlert error={error} withAction onRetry={reload} /> : <PageStatus />;

  const { account, payments } = data;
  const booking = params.get('atendimento');
  const quote = params.get('orcamento');
  const asked = booking ? `booking:${booking}` : quote ? `quote:${quote}` : '';
  return (
    <>
      <ErrorAlert error={error} />
      {(account !== 'active' || data.bookings.length + data.quotes.length === 0) && <AsaasFinancialNotice />}
      {account === 'none' || account === 'stuck' ? (
        <EmptyState title={t.semConta} action={{ label: t.cadastrar, to: '/pro/ganhos#conta' }} />
      ) : account === 'closed' ? (
        <EmptyState title={t.fechada} text={ganhos.conta.direto} />
      ) : account !== 'active' ? (
        <AccountNotice state={account} />
      ) : data.bookings.length + data.quotes.length === 0 ? (
        <EmptyState title={t.nada} text={t.nadaTexto} action={{ label: t.verClientes, to: '/pro/clientes' }} />
      ) : (
        <ChargeForm key={`${asked} ${round}`} providerId={provider.id} data={data} initialTarget={round ? '' : asked} again={round > 0} onAgain={() => setRound(count => count + 1)} onCreated={reload} />
      )}
      {payments.length > 0 && (
        <section aria-labelledby="cob-lista" className="space-y-3">
          <h2 id="cob-lista" className={heading}>{t.suas}</h2>
          <ul className="space-y-3">
            {payments.map(payment => (
              <PaymentItem key={payment.id} payment={payment} who={data.payers.get(payment.booking_id ?? payment.quote_id ?? '') ?? ganhos.cliente} today={data.today} />
            ))}
          </ul>
          <MoreOptions>
            <Button variant="secondary" onClick={() => exportPayments(payments, { method: t.formas, status: t.situacao })}>{t.baixar}</Button>
            {payments.some(payment => INVOICEABLE.includes(payment.status)) && (
              <p className="text-base text-gray-700">
                <a {...externalLinkProps(NFSE_ISSUER_URL)} className={`${linkClass} inline-flex min-h-11 items-center`}>{t.nota}</a> {t.notaDica}
              </p>
            )}
          </MoreOptions>
        </section>
      )}
    </>
  );
};

/** `/pro/cobrancas` on the simple screens: what to charge, the CPF when it is missing, and the message ready to send. */
const CobrancasSimples: React.FC = () => {
  const { provider } = useProvider();
  return (
    <div className={`mx-auto max-w-xl space-y-6 ${simpleScope}`}>
      {/* A provider that is not approved never reads payments: the database refuses and the screen only explains */}
      {provider.status === 'approved' ? <Charges provider={provider} /> : <BeforeApproval status={provider.status} screen="cobrancas" />}
    </div>
  );
};

export default CobrancasSimples;
