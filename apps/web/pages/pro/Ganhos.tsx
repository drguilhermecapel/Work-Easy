import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import AccountNotice from '../../components/pro/AccountNotice';
import CommissionTerms from '../../components/pro/CommissionTerms';
import { accountState, earningTotals, listEarnings, type Earning, type EarningState } from '../../components/pro/earnings';
import FocusedStatus from '../../components/ui/FocusedStatus';
import LegacyRenewal from '../../components/pro/LegacyRenewal';
import MoreOptions from '../../components/pro/MoreOptions';
import PayoutCard, { KeyForm } from '../../components/pro/PayoutCard';
import { useProvider } from '../../components/pro/proContext';
import ProPage from '../../components/pro/ProPage';
import VerificationStepsPanel from '../../components/pro/VerificationStepsPanel';
import ReceivingWizard from '../../components/pro/ReceivingWizard';
import AsaasFinancialNotice from '../../components/AsaasFinancialNotice';
import Button from '../../components/ui/Button';
import { cardClassRoomy } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import LinkButton from '../../components/ui/LinkButton';
import { simpleScope } from '../../components/ui/simpleScope';
import { loadPublicSettings } from '../../config/features';
import { ganhos as t } from '../../copy/trabalho/ganhos';
import { receber } from '../../copy/trabalho/receber';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useWhenHere } from '../../lib/whenHere';
import { usePolling } from '../../lib/usePolling';
import { listMyEarnings } from '../../services/charges';
import { listMyBookings } from '../../services/proAgenda';
import { getMyPaymentAccount, getMyReceiving } from '../../services/proBilling';
import { monthStartSaoPaulo } from '../../services/proFormat';
import { listQuotes } from '../../services/quotes';
import { serviceCommissionOptions } from '../../services/serviceCommission';

// Plan QT-11: how much the person has to receive and received, and where to receive it, asked
// only when there is money to come.

const SHOWN = 10;

const load = async (providerId: string, approved: boolean, own: boolean) => {
  const [payments, bookings, options, account, settings] = await Promise.all([
    listMyEarnings(providerId),
    listMyBookings(providerId),
    serviceCommissionOptions(),
    approved ? (own ? getMyPaymentAccount : getMyReceiving)(providerId) : Promise.resolve(null),
    loadPublicSettings(),
  ]);
  const quotes = payments.some(item => item.quote_id) ? await listQuotes(providerId) : [];
  const now = Date.now();
  const lines = listEarnings(payments, bookings, now);
  const titles = new Map<string, string>();
  for (const item of bookings) titles.set(item.id, `${findOccupation(item.occupation_slug)?.name ?? item.occupation_slug} · ${item.clientName ?? t.cliente}`);
  for (const item of quotes) titles.set(item.id, item.title);
  return {
    lines,
    titles,
    totals: earningTotals(lines, monthStartSaoPaulo()),
    options,
    account: accountState(account, now),
    pendingDocuments: account?.status === 'pending_kyc',
    // The client's money waits for the confirmation, and the Pix key is all it takes to receive (DD240)
    kept: settings.escrowEnabled,
    payout: settings.payoutEnabled || settings.escrowEnabled,
    // The first job of the app that waits for the payment, late or not
    needsAccount: bookings.some(item => item.origin === 'platform' && item.status === 'accepted' && item.price_cents > 0),
  };
};

const STATE_LOOK: Record<EarningState, string> = {
  esperando: 'bg-amber-100 text-amber-800',
  guardado: 'bg-blue-100 text-blue-800',
  pago: 'bg-blue-100 text-blue-800',
  recebido: 'bg-green-100 text-green-800',
  devolvido: 'bg-gray-100 text-gray-700',
  problema: 'bg-red-100 text-red-800',
};

/** What the client paid and what comes out of it, one idea per line; with a commission, also what is left. */
const Amounts: React.FC<{ item: Earning }> = ({ item }) => {
  const charged = formatCents(item.chargedCents);
  if (item.state === 'devolvido') return <p>{t.cobrado(charged)}</p>;
  const paid = item.state === 'guardado' || item.state === 'pago' || item.state === 'recebido';
  const main = item.tariff ? (paid ? t.clientePagou : t.clientePaga)(charged) : t.recebe(formatCents(item.netCents));
  return (
    <>
      <p className="text-xl font-bold text-gray-900">{main}</p>
      {!item.tariff && <p>{t.cobrado(charged)}</p>}
      <p>{item.tariff ? t.menosTarifa : t.comissao(formatCents(item.feeCents))}</p>
    </>
  );
};

const EarningItem: React.FC<{ item: Earning; title: string }> = ({ item, title }) => (
  <li className={`${cardClassRoomy} space-y-1 text-base text-gray-700`}>
    <h3 className="font-semibold text-gray-800 break-words">{title}</h3>
    <Amounts item={item} />
    <p className="pt-1">
      <span className={`inline-block rounded-2xl px-3 py-1 font-semibold ${STATE_LOOK[item.state]}`}>
        {t.situacao[item.state]}{item.receivedAt ? ` ${t.em(formatDateBR(item.receivedAt))}` : ''}
      </span>
    </p>
    {item.expectedOn && <p>{receber.previsto(formatDateBR(`${item.expectedOn}T12:00:00Z`))}</p>}
  </li>
);

const title = 'text-lg font-bold text-gray-800';

const Content: React.FC = () => {
  const { provider } = useProvider();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const approved = provider.status === 'approved';
  // The questions are an entry of the history of their own, so the phone's Back returns from the first one to this
  // page. "Cadastrar" on the other screens comes straight to them, and who leaves them still finds the offer here
  // `#conta` is the full account, which only the charges to one's own clients ask for when the platform keeps the
  // payments of the jobs (DD240)
  const own = hash === '#conta';
  const filling = own || hash === '#recebimento';
  const { data, error, reload } = useAsync(() => load(provider.id, approved, own), `${provider.id}:${provider.status}:${own}`);
  const [asked] = useState(filling);
  // The data went in, before the next read of the account says so: never offers it again in between
  const [sent, setSent] = useState(false);
  // The account can take seconds to be created: who went to another screen meanwhile stays there
  const whenHere = useWhenHere();
  const [all, setAll] = useState(false);
  const canFill = approved && (data?.account === 'stuck' || (data?.account === 'none' && !sent));
  usePolling(reload, { enabled: Boolean(data) && !(canFill && filling), intervalMs: 30_000, slowIntervalMs: 60_000 });
  if (!data) return error ? <div className={simpleScope}><ErrorAlert error={error} withAction onRetry={reload} /></div> : <PageStatus />;

  const leave = () => {
    navigate('/pro/ganhos', { replace: true });
    reload();
  };
  const done = () => {
    setSent(true);
    whenHere(leave);
  };
  if (canFill && filling) return data.kept && !own ? <div className={cardClassRoomy}><KeyForm onExit={leave} onSaved={done} /></div> : <ReceivingWizard onExit={leave} onDone={done} />;

  const offer = canFill && (data.needsAccount || asked || data.account === 'stuck');
  const toAccept = data.options.filter(option => option.charging_enabled && !option.accepted_at);
  const others = data.options.filter(option => !toAccept.includes(option));
  // Without a commission to accept or accepted, none is charged (private.service_fee_cents): its rules would only confuse
  const rules = data.options.length === 0
    ? [t.como.gratis, t.como.nada, t.como.soAceitando, t.como.soTarifa]
    : [t.como.gratis, t.como.comissao, t.como.recorrente, t.como.tarifa, t.como.proprios];
  return (
    <>
      {Boolean(error) && <div className={simpleScope}><ErrorAlert error={error} /></div>}
      {sent && data.account === 'active' && <FocusedStatus>{t.conta.ativa}</FocusedStatus>}
      {offer && (
        <section aria-labelledby="ganhos-conta" className={`${cardClassRoomy} space-y-3`}>
          <h2 id="ganhos-conta" className={title}>{t.conta.titulo}</h2>
          <AsaasFinancialNotice />
          <p className="text-base text-gray-700">{data.account === 'stuck' ? t.conta.retomar : data.kept ? t.conta.textoChave : t.conta.texto}</p>
          <Button variant="simple" onClick={() => navigate('#recebimento')}>{t.conta.botao}</Button>
        </section>
      )}
      {data.pendingDocuments ? <VerificationStepsPanel key={provider.id} /> :
        (data.account === 'creating' || data.account === 'help') && <AccountNotice state={data.account} />}
      {((data.payout && data.account === 'active') || data.lines.some(item => item.kept)) && <PayoutCard />}
      <section aria-label={t.titulo} className={`${cardClassRoomy} space-y-3`}>
        <dl className="space-y-3">
          {([[t.aReceber, data.totals.toReceive], [t.recebidoMes, data.totals.receivedThisMonth]] as const).map(([label, cents]) => (
            <div key={label}>
              <dt className="text-base text-gray-600">{label}</dt>
              <dd className="text-2xl font-bold text-gray-900">{formatCents(cents)}</dd>
            </div>
          ))}
        </dl>
        {data.lines.some(item => item.tariff) && <p className="text-base text-gray-600">{data.lines.every(item => item.tariff) ? t.tarifa : t.tarifaEmParte}</p>}
        {data.account === 'active' && !sent && <p className="text-base text-green-700">{t.conta.ativa}</p>}
        {!offer && !(data.payout && data.account === 'active') && !data.lines.some(item => item.kept) && <AsaasFinancialNotice />}
        {!approved && <p className="text-base text-gray-700">{t.conta.aguarde}</p>}
        {data.account === 'closed' && <p className="text-base text-gray-700">{t.conta.direto}</p>}
        {canFill && !offer && <p className="text-base text-gray-700">{data.kept ? t.conta.depoisChave : t.conta.depois}</p>}
      </section>
      {data.account === 'active' && !data.payout && <AccountNotice state="active" />}
      {toAccept.length > 0 && (
        <section aria-labelledby="ganhos-condicoes" className={`${cardClassRoomy} space-y-3`}>
          <h2 id="ganhos-condicoes" className={title}>{t.condicoes.titulo}</h2>
          <CommissionTerms options={toAccept} onAccepted={reload} />
        </section>
      )}
      <section aria-labelledby="ganhos-trabalhos" className="space-y-3">
        <h2 id="ganhos-trabalhos" className={title}>{t.trabalhos}</h2>
        {data.lines.length === 0 ? (
          <EmptyState title={t.nenhum} text={t.nenhumTexto} action={approved ? { label: t.verPedidos, to: '/pro/pedidos' } : undefined} />
        ) : (
          <ul className="space-y-3">
            {data.lines.slice(0, all ? undefined : SHOWN).map(item => (
              <EarningItem key={item.id} item={item} title={data.titles.get(item.bookingId ?? item.quoteId ?? '') ?? t.cobranca} />
            ))}
          </ul>
        )}
        {!all && data.lines.length > SHOWN && <LinkButton onClick={() => setAll(true)}>{t.verTodos}</LinkButton>}
      </section>
      <MoreOptions label={t.como.titulo}>
        <ul className="list-disc space-y-2 pl-5 text-base text-gray-700">
          {data.kept && <li>{t.como.confirmacao}</li>}
          {rules.map(line => <li key={line}>{line}</li>)}
        </ul>
        {others.length > 0 && <CommissionTerms options={others} onAccepted={reload} />}
      </MoreOptions>
      <LegacyRenewal providerId={provider.id} />
    </>
  );
};

const Ganhos: React.FC = () => (
  <ProPage title={t.titulo}>
    <div className={`mx-auto max-w-xl space-y-5 ${simpleScope}`}><Content /></div>
  </ProPage>
);

export default Ganhos;
