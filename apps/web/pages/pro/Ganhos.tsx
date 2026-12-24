import React, { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import CommissionTerms from '../../components/pro/CommissionTerms';
import { accountState, earningTotals, listEarnings, type Earning, type EarningState } from '../../components/pro/earnings';
import LegacyRenewal from '../../components/pro/LegacyRenewal';
import MoreOptions from '../../components/pro/MoreOptions';
import PayoutCard from '../../components/pro/PayoutCard';
import { useProvider } from '../../components/pro/proContext';
import ProPage from '../../components/pro/ProPage';
import ReceivingWizard from '../../components/pro/ReceivingWizard';
import Button from '../../components/ui/Button';
import { cardClassRoomy, simpleSecondaryButton } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import LinkButton from '../../components/ui/LinkButton';
import { simpleScope } from '../../components/ui/simpleScope';
import { features, loadPublicSettings } from '../../config/features';
import { ganhos as t } from '../../copy/trabalho/ganhos';
import { receber } from '../../copy/trabalho/receber';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { usePolling } from '../../lib/usePolling';
import { externalLinkProps } from '../../platform/external';
import { listMyEarnings } from '../../services/charges';
import { listMyBookings } from '../../services/proAgenda';
import { getMyPaymentAccount } from '../../services/proBilling';
import { monthStartSaoPaulo } from '../../services/proFormat';
import { listQuotes } from '../../services/quotes';
import { serviceCommissionOptions } from '../../services/serviceCommission';
import { conciergeLink } from '../cliente/concierge';

// Plan QT-11 (ui_journeys.trabalho): how much the person has to receive and received, and where to receive it, asked
// only when there is money to come.

const SHOWN = 10;

const load = async (providerId: string, approved: boolean) => {
  const [payments, bookings, options, account, settings] = await Promise.all([
    listMyEarnings(providerId),
    listMyBookings(providerId),
    serviceCommissionOptions(),
    approved ? getMyPaymentAccount(providerId) : Promise.resolve(null),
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
    payout: settings.payoutEnabled,
    // The first job of the app that waits for the payment, late or not
    needsAccount: bookings.some(item => item.origin === 'platform' && item.status === 'accepted' && item.price_cents > 0),
  };
};

const STATE_LOOK: Record<EarningState, string> = {
  esperando: 'bg-amber-100 text-amber-800',
  pago: 'bg-blue-100 text-blue-800',
  recebido: 'bg-green-100 text-green-800',
  devolvido: 'bg-gray-100 text-gray-700',
  problema: 'bg-red-100 text-red-800',
};

const EarningItem: React.FC<{ item: Earning; title: string }> = ({ item, title }) => (
  <li className={`${cardClassRoomy} space-y-1 text-base text-gray-700`}>
    <h3 className="font-semibold text-gray-800 break-words">{title}</h3>
    {item.state !== 'devolvido' && <p className="text-xl font-bold text-gray-900">{t.recebe(formatCents(item.netCents))}</p>}
    <p>{t.cobrado(formatCents(item.chargedCents))}</p>
    {item.state !== 'devolvido' && <p>{item.tariff ? t.menosTarifa : t.comissao(formatCents(item.feeCents))}</p>}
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
  const { hash } = useLocation();
  const approved = provider.status === 'approved';
  const { data, error, reload } = useAsync(() => load(provider.id, approved), `${provider.id}:${provider.status}`);
  // "Cadastrar" on the home and "Ativar recebimento" on the charges come with #recebimento: straight to the questions
  const asked = hash === '#recebimento';
  const [filling, setFilling] = useState(asked);
  const [all, setAll] = useState(false);
  const canFill = approved && data !== undefined && (data.account === 'none' || data.account === 'stuck');
  usePolling(reload, { enabled: Boolean(data) && !(canFill && filling), intervalMs: 30_000, slowIntervalMs: 60_000 });
  if (!data) return error ? <ErrorAlert error={error} withAction onRetry={reload} /> : <PageStatus />;

  if (canFill && filling) return <ReceivingWizard onExit={() => { setFilling(false); reload(); }} onDone={() => { setFilling(false); reload(); }} />;

  const phone = features.conciergeWhatsApp;
  const offer = canFill && (data.needsAccount || asked || data.account === 'stuck');
  const toAccept = data.options.filter(option => option.charging_enabled && !option.accepted_at);
  const others = data.options.filter(option => !toAccept.includes(option));
  return (
    <>
      <ErrorAlert error={error} />
      {offer && (
        <section aria-labelledby="ganhos-conta" className={`${cardClassRoomy} space-y-3`}>
          <h2 id="ganhos-conta" className={title}>{t.conta.titulo}</h2>
          <p className="text-base text-gray-700">{data.account === 'stuck' ? t.conta.retomar : t.conta.texto}</p>
          <Button variant="simple" onClick={() => setFilling(true)}>{t.conta.botao}</Button>
        </section>
      )}
      {data.account === 'creating' && <p role="status" className="text-base text-gray-700">{t.conta.preparando}</p>}
      {data.account === 'help' && (
        <div className={`${cardClassRoomy} space-y-3`}>
          <p className="text-base text-gray-700">{t.conta.ajuda}</p>
          {phone ? (
            <a {...externalLinkProps(conciergeLink(phone, t.conta.ajudaMensagem))} className={simpleSecondaryButton}>{t.conta.falar}</a>
          ) : (
            <Link to="/sac" className={simpleSecondaryButton}>{t.conta.falar}</Link>
          )}
        </div>
      )}
      {data.payout && data.account === 'active' && <PayoutCard />}
      <section aria-label={t.titulo} className={`${cardClassRoomy} space-y-3`}>
        <dl className="space-y-3">
          {([[t.aReceber, data.totals.toReceive], [t.recebidoMes, data.totals.receivedThisMonth]] as const).map(([label, cents]) => (
            <div key={label}>
              <dt className="text-base text-gray-600">{label}</dt>
              <dd className="text-2xl font-bold text-gray-900">{formatCents(cents)}</dd>
            </div>
          ))}
        </dl>
        {data.lines.some(item => item.tariff) && <p className="text-base text-gray-600">{t.tarifa}</p>}
        {data.account === 'active' && <p className="text-base text-green-700">{t.conta.ativa}</p>}
        {!approved && <p className="text-base text-gray-700">{t.conta.aguarde}</p>}
        {canFill && !offer && <p className="text-base text-gray-700">{t.conta.depois}</p>}
      </section>
      {toAccept.length > 0 && (
        <section aria-labelledby="ganhos-condicoes" className={`${cardClassRoomy} space-y-3 ${simpleScope}`}>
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
          {[t.como.gratis, t.como.comissao, t.como.recorrente, t.como.tarifa, t.como.proprios].map(line => <li key={line}>{line}</li>)}
        </ul>
        {data.options.length === 0 ? <p className="text-base text-gray-700">{t.como.nenhuma}</p> : <CommissionTerms options={others} onAccepted={reload} />}
      </MoreOptions>
      <div className={simpleScope}><LegacyRenewal providerId={provider.id} /></div>
    </>
  );
};

/** With the switch off the old screen answers, and the other way round (pages/pro/Recebimentos.tsx). */
const Ganhos: React.FC = () => {
  const { isNew, ready } = useJourney('trabalho');
  const { hash } = useLocation();
  if (!ready) return <PageStatus />;
  if (!isNew) return <Navigate to={{ pathname: '/pro/recebimentos', hash }} replace />;
  return (
    <ProPage title={t.titulo} banner={false}>
      <div className="mx-auto max-w-xl space-y-5"><Content /></div>
    </ProPage>
  );
};

export default Ganhos;
