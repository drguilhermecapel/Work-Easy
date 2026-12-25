import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { AppError, errorMessage } from '../../lib/errors';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import type { ChargeResult, PaymentMethod, PaymentRow } from '../../services/charges';
import { formatPeriodBR } from '../../services/proFormat';
import type { QuoteRow } from '../../services/quotes';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { NfseLink, NfseNote } from '../../components/pro/Nfse';
import PixBox from '../../components/pro/PixBox';
import ProPage from '../../components/pro/ProPage';
import { useProvider } from '../../components/pro/proContext';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_STYLES, PROVIDER_STATUS_HELP } from '../../components/pro/labels';
import { Badge, Card, EmptyState, Field, SectionTitle } from '../../components/pro/ui';
import { inputClass, linkClass, primaryButton, secondaryButton } from '../../components/pro/styles';
import { exportPayments, INVOICEABLE, loadCharges, METHODS, NEW_CLIENT, PAID, useCharge, type ChargesData } from '../../components/pro/useCharge';

// The same page in everyday words, on the simple screens
const SimpleCharges = lazy(() => import('./CobrancasSimples'));

const ChargeResultCard: React.FC<{ result: ChargeResult }> = ({ result }) => (
  <Card as="section" className="space-y-3">
    <h3 className="text-lg font-bold text-gray-800">{result.reused ? 'Cobrança já existente' : 'Cobrança criada'}</h3>
    <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
      <strong>{formatCents(result.amount_cents)}</strong> · {PAYMENT_METHOD_LABELS[result.method]}
      {result.due_date ? ` · vence em ${formatDateBR(result.due_date)}` : ''}
      <Badge className={PAYMENT_STATUS_STYLES[result.status]}>{PAYMENT_STATUS_LABELS[result.status]}</Badge>
    </p>
    {result.reused && <p className="text-xs text-gray-500">Já havia uma cobrança aberta para este item; ela foi mantida.</p>}
    <PixBox idPrefix="nova" pixPayload={result.pix?.payload ?? null} pixQrCode={result.pix?.qr_code_base64 ?? null} invoiceUrl={result.invoice_url} amountCents={result.amount_cents} />
    {result.method === 'credit_card' && (
      <p className="text-xs text-gray-500">O cliente paga o cartão na página do Asaas. O WorkEasy não recebe nem guarda dados de cartão.</p>
    )}
  </Card>
);

const PROBLEMS = {
  target: 'Escolha o atendimento ou o orçamento a cobrar.',
  payer: 'Escolha o cliente que paga.',
  document: errorMessage(new AppError('cpf_cnpj_required')),
};

const ChargeForm: React.FC<{ data: ChargesData; initialTarget: string; onCreated: () => void }> = ({ data, initialTarget, onCreated }) => {
  const {
    target, pick, method, setMethod, dueDate, setDueDate, description, setDescription,
    clients, client, linkedId, newName, payerId, pickPayer, chosenId, needsDocument, cpfCnpj, writeDocument,
    problemOf, attempts, busy, error, submit, result,
  } = useCharge({ data, initialTarget, problems: PROBLEMS, onCreated });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (attempts > 0) form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
  }, [attempts]);

  if (data.bookings.length + data.quotes.length === 0) {
    return (
      <EmptyState>
        Nada a cobrar por aqui ainda. Crie um atendimento com cliente seu em <Link to="/pro/agenda" className={linkClass}>Agenda</Link> ou espere
        o cliente aceitar um orçamento em <Link to="/pro/orcamentos" className={linkClass}>Orçamentos</Link>.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <form ref={form} onSubmit={submit} className="space-y-4" noValidate aria-label="Nova cobrança">
        <Field id="cob-alvo" label="O que cobrar" error={problemOf('cob-alvo')}>
          <select id="cob-alvo" className={inputClass} value={target} disabled={busy} onChange={e => pick(e.target.value)}>
            <option value="">Escolha…</option>
            {data.bookings.length > 0 && (
              <optgroup label="Atendimentos com cliente seu">
                {data.bookings.map(item => (
                  <option key={item.id} value={`booking:${item.id}`}>
                    {`${item.clientName ?? 'Cliente'}, ${findOccupation(item.occupation_slug)?.name ?? item.occupation_slug}, ${formatPeriodBR(item.period)}, ${formatCents(item.price_cents)}`}
                  </option>
                ))}
              </optgroup>
            )}
            {data.quotes.length > 0 && (
              <optgroup label="Orçamentos aceitos">
                {data.quotes.map((item: QuoteRow) => (
                  <option key={item.id} value={`quote:${item.id}`}>
                    {`${item.title}, ${item.client_name ?? 'sem cliente'}, ${formatCents(item.total_cents)}`}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field id="cob-forma" label="Forma de pagamento">
            <select id="cob-forma" className={inputClass} value={method} onChange={e => setMethod(e.target.value as PaymentMethod)}>
              {METHODS.map(item => (
                <option key={item} value={item}>
                  {PAYMENT_METHOD_LABELS[item]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="cob-vencimento" label="Vencimento (opcional)" hint="Sem data, vence no dia seguinte.">
            <input id="cob-vencimento" type="date" min={data.today} className={inputClass} value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </Field>
        </div>
        <Field id="cob-descricao" label="Descrição na fatura (opcional)">
          <input id="cob-descricao" className={inputClass} maxLength={300} value={description} onChange={e => setDescription(e.target.value)} />
        </Field>
        <fieldset className="space-y-3 border border-gray-100 rounded-xl p-3">
          <legend className="text-sm font-medium text-gray-700 px-1">Quem paga</legend>
          {!target ? (
            <p className="text-sm text-gray-500">Escolha o que cobrar para ver o cliente.</p>
          ) : linkedId ? (
            <p className="text-sm text-gray-700">
              Cliente: <strong>{client?.name ?? 'cliente do seu CRM'}</strong>
            </p>
          ) : (
            <Field id="cob-cliente" label="Cliente do seu CRM" hint="O orçamento ainda não está ligado a um cliente do CRM." error={problemOf('cob-cliente')}>
              <select
                id="cob-cliente"
                className={inputClass}
                value={payerId}
                disabled={busy}
                onChange={e => pickPayer(e.target.value)}
              >
                <option value="">Escolha…</option>
                {newName !== null && <option value={NEW_CLIENT}>{`Cadastrar ${newName} no CRM`}</option>}
                {clients.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {Boolean(chosenId) && (
            <Field
              id="cob-documento"
              label={needsDocument ? 'CPF ou CNPJ do cliente' : 'Trocar o CPF ou CNPJ (opcional)'}
              hint={
                needsDocument
                  ? 'O Asaas exige o documento para emitir a cobrança. Ele fica salvo no cadastro do cliente.'
                  : 'O documento deste cliente já está salvo. Preencha só se precisar corrigi-lo.'
              }
              error={problemOf('cob-documento')}
            >
              <input
                id="cob-documento"
                className={inputClass}
                inputMode="numeric"
                autoComplete="off"
                value={cpfCnpj}
                onChange={e => writeDocument(e.target.value)}
              />
            </Field>
          )}
          <p className="text-xs text-gray-500">
            O nome, o e-mail e o celular de quem paga vêm do cadastro em{' '}
            <Link to="/pro/clientes" className={linkClass}>
              Clientes
            </Link>
            .
          </p>
        </fieldset>
        <p className="text-xs text-gray-500">
          A cobrança é feita na sua conta de recebimento no Asaas, sem taxa do WorkEasy. Cartão e boleto são pagos na página do Asaas: dados de
          cartão nunca passam pelo app.
        </p>
        <ErrorAlert error={error} />
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? 'Criando…' : 'Criar cobrança'}
        </button>
      </form>
      {result && <ChargeResultCard result={result} />}
    </div>
  );
};

const PaymentItem: React.FC<{ payment: PaymentRow }> = ({ payment }) => (
  <Card as="li">
    <div className="flex flex-wrap items-center gap-2 mb-1">
      <span className="font-semibold text-gray-900">{formatCents(payment.amount_cents)}</span>
      <Badge className={PAYMENT_STATUS_STYLES[payment.status]}>{PAYMENT_STATUS_LABELS[payment.status]}</Badge>
      <span className="text-xs text-gray-500">{payment.quote_id ? 'Orçamento' : 'Atendimento'}</span>
    </div>
    <p className="text-sm text-gray-600">
      {PAYMENT_METHOD_LABELS[payment.method]}
      {payment.due_date ? ` · vence em ${formatDateBR(payment.due_date)}` : ''} · criada em {formatDateBR(payment.created_at)}
    </p>
    {payment.platform_fee_cents > 0 && (payment.status === 'pending' || PAID.includes(payment.status)) && (
      <p className="text-xs text-gray-500">
        {payment.status === 'pending' ? 'Valores previstos · ' : 'Valores originais do contrato · '}
        comissão de {formatCents(payment.platform_fee_cents)} · repasse de {formatCents(payment.amount_cents - payment.platform_fee_cents)}.
      </p>
    )}
    {payment.status === 'pending' && (payment.pix_payload || payment.invoice_url) && (
      <details className="mt-3">
        <summary className="cursor-pointer text-sm text-primary font-medium">Pix e link da fatura</summary>
        <div className="mt-3">
          <PixBox idPrefix={`pag-${payment.id}`} pixPayload={payment.pix_payload} pixQrCode={payment.pix_qr_code} invoiceUrl={payment.invoice_url} amountCents={payment.amount_cents} />
        </div>
      </details>
    )}
    {INVOICEABLE.includes(payment.status) && (
      <p className="mt-2">
        <NfseLink />
      </p>
    )}
  </Card>
);

const Charges: React.FC = () => {
  const { provider } = useProvider();
  const [params] = useSearchParams();
  const approved = provider.status === 'approved';
  // A provider that is not approved never reads payments: the database refuses and the screen only explains
  const data = useAsync(() => (approved ? loadCharges(provider.id) : Promise.resolve(null)), `${provider.id}:${approved}`);

  const queryTarget = params.get('atendimento') ? `booking:${params.get('atendimento')}` : params.get('orcamento') ? `quote:${params.get('orcamento')}` : '';

  if (!approved) {
    return (
      <Card as="section">
        <h2 className="text-lg font-bold text-gray-800 mb-2">Cobranças ainda não liberadas</h2>
        <p className="text-sm text-gray-600">{PROVIDER_STATUS_HELP[provider.status]}</p>
        <Link to="/pro/cadastro" className={`${primaryButton} mt-4`}>
          Ir para o cadastro
        </Link>
      </Card>
    );
  }
  if (data.loading && !data.data) return <PageStatus />;

  return (
    <div className="space-y-5">
      <ErrorAlert error={data.error} />
      {data.data && (
        <>
          <section aria-labelledby="cob-nova" className="space-y-3">
            <SectionTitle id="cob-nova">Nova cobrança</SectionTitle>
            {data.data.account !== 'active' ? (
              <Card>
                <p className="text-sm text-gray-700">
                  Para cobrar, ative o recebimento: o WorkEasy cria a sua conta de recebimento no Asaas com os seus dados fiscais.
                </p>
                <Link to="/pro/recebimentos#recebimento" className={`${primaryButton} mt-3`}>
                  Ativar recebimento
                </Link>
              </Card>
            ) : (
              <Card>
                <ChargeForm key={queryTarget} data={data.data} initialTarget={queryTarget} onCreated={data.reload} />
              </Card>
            )}
          </section>
          <section aria-labelledby="cob-lista" className="space-y-3">
            <SectionTitle
              id="cob-lista"
              action={
                data.data.payments.length > 0 ? (
                  <button type="button" className={secondaryButton} onClick={() => exportPayments(data.data?.payments ?? [], { method: PAYMENT_METHOD_LABELS, status: PAYMENT_STATUS_LABELS })}>
                    <Download size={16} aria-hidden="true" /> Exportar CSV
                  </button>
                ) : undefined
              }
            >
              Suas cobranças
            </SectionTitle>
            {data.data.payments.some(payment => INVOICEABLE.includes(payment.status)) && <NfseNote />}
            {data.data.payments.length === 0 ? (
              <EmptyState>Nenhuma cobrança ainda. Quando você criar uma, ou um cliente pagar pelo app, ela aparece aqui.</EmptyState>
            ) : (
              <ul className="space-y-3">
                {data.data.payments.map(payment => (
                  <PaymentItem key={payment.id} payment={payment} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
};

const Cobrancas: React.FC = () => {
  const { isNew } = useJourney('trabalho');
  return (
    <ProPage title="Cobranças" banner={false}>
      {isNew ? <Suspense fallback={<PageStatus />}><SimpleCharges /></Suspense> : <Charges />}
    </ProPage>
  );
};

export default Cobrancas;
