import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AppError } from '../../lib/errors';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { activateReceiving, cancelPro, getMyPaymentAccount, getMySubscription, type OnboardResult } from '../../services/proBilling';
import { findOccupation } from '../../catalog';
import { acceptServiceCommission, serviceCommissionOptions, type ServiceCommissionOption } from '../../services/serviceCommission';
import { onlyDigits, parseReaisToCents } from '../../services/proFormat';
import ErrorAlert from '../../components/ErrorAlert';
import ProPage from '../../components/pro/ProPage';
import { useProvider } from '../../components/pro/proContext';
import { PROVIDER_STATUS_LABELS } from '../../components/pro/labels';
import { Card, ConfirmButton, Field, SectionTitle } from '../../components/pro/ui';
import { inputClass, primaryButton, secondaryButton } from '../../components/pro/styles';

const ServiceCommissionSection: React.FC<{ providerId: string; version: number }> = ({ providerId, version }) => {
  const options = useAsync(serviceCommissionOptions, `${providerId}:${version}`, { keepDataOnError: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const accept = async (option: ServiceCommissionOption) => {
    setBusy(true);
    setError(null);
    try {
      await acceptServiceCommission(option);
      options.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="section" className="space-y-3 text-sm text-gray-700">
      <SectionTitle id="politica-comissao">Como funciona o repasse</SectionTitle>
      <p>
        A área profissional é gratuita e você pode enviar propostas sem limite mensal.
        O Work Easy desconta <strong>10% por serviço ou plantão</strong> contratado e pago pela plataforma
        quando a cobrança está liberada e você aceitou as condições da ocupação. A regra vale a cada contratação,
        inclusive as recorrentes, sem teto.
      </p>
      <p className="rounded-xl bg-gray-50 p-3">
        Se o cliente pagar <strong>R$ 100,00</strong>, você recebe <strong>R$ 90,00</strong>.
        O Work Easy fica com R$ 10,00 e cobre as tarifas do pagamento.
      </p>
      <p>
        Não há comissão sobre clientes próprios, escalas combinadas fora do aplicativo ou serviços sem liberação.
        Nas cobranças de clientes próprios, as tarifas do Asaas continuam valendo.
      </p>
      {options.loading && <p role="status">Consultando as condições das suas ocupações…</p>}
      {!options.loading && !options.error && options.data?.length === 0 && (
        <p>Nenhuma ocupação sua tem uma política de comissão disponível no momento.</p>
      )}
      {options.data?.map(option => (
        <div key={`${option.occupation_slug}:${option.version}`} className="mt-3 space-y-2">
          <h3 className="font-medium">{findOccupation(option.occupation_slug)?.name ?? option.occupation_slug}</h3>
          {!option.charging_enabled && <p>A cobrança desta versão está desativada.</p>}
          <a className="text-sm underline" href={option.terms_reference} target="_blank" rel="noopener noreferrer">Ler as condições da versão {option.version}</a>
          {option.accepted_at && option.applies_from ? <p>Política aceita. Vigência a partir de {formatDateBR(option.applies_from)}.</p> : option.charging_enabled && (
            <ConfirmButton label="Revisar aceite" question="Você aceita o desconto de 10% em cada nova contratação elegível desta ocupação?"
              confirmLabel="Aceitar a política de 10%" disabled={busy} onConfirm={() => accept(option)} />
          )}
        </div>
      ))}
      <ErrorAlert error={error ?? options.error} />
    </Card>
  );
};

// Existing renewals can still be stopped. This never creates or reactivates a subscription.
const LegacyRenewal: React.FC<{ providerId: string; version: number }> = ({ providerId, version }) => {
  const subscription = useAsync(() => getMySubscription(providerId), `${providerId}:${version}`);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await cancelPro();
      setNotice(result.pro_until
        ? `Renovação cancelada. O período já pago segue até ${formatDateBR(result.pro_until)}.`
        : 'Renovação cancelada.');
      subscription.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  if (notice) return <p role="status" className="text-sm text-gray-700">{notice}</p>;
  const row = subscription.data;
  if (!row || row.status === 'canceled' || row.canceled_at) return <ErrorAlert error={subscription.error} />;
  return (
    <Card as="section">
      <SectionTitle id="renovacao-anterior">Renovação anterior</SectionTitle>
      {row.current_period_end && <p className="mb-3 text-sm">Período vigente até {formatDateBR(row.current_period_end)}.</p>}
      <ConfirmButton label="Cancelar renovação" question="Cancelar a renovação anterior?" confirmLabel="Sim, cancelar" disabled={busy} onConfirm={cancel} />
      <ErrorAlert error={error} />
    </Card>
  );
};

// ---- Receiving account ----------------------------------------------------------------

const ACCOUNT_TEXT: Record<string, string> = {
  active: 'Recebimento ativo. Você já pode cobrar os seus clientes.',
  creating: 'Ativação em andamento. Aguarde alguns instantes e use “Atualizar situação”.',
  key_not_stored: 'A conta de recebimento foi criada, mas a ativação não foi concluída. Fale com o suporte para finalizar.',
  key_not_returned: 'A conta de recebimento foi criada, mas a ativação não foi concluída. Fale com o suporte para finalizar.',
};

const COMPANY_TYPES = [
  { value: 'MEI', label: 'MEI' },
  { value: 'INDIVIDUAL', label: 'Empresário individual' },
  { value: 'LIMITED', label: 'Sociedade limitada' },
  { value: 'ASSOCIATION', label: 'Associação' },
] as const;

/** asaas-onboard takes over a reservation stuck in `creating` after this long (5 minutes). */
const CREATING_RESUME_AFTER_MS = 5 * 60 * 1000;

const ReceivingSection: React.FC<{ version: number }> = ({ version }) => {
  const { provider, userId } = useProvider();
  const account = useAsync(async () => ({ row: await getMyPaymentAccount(userId), at: Date.now() }), `${userId}:account:${version}`);
  const [form, setForm] = useState({
    name: provider.display_name,
    email: '',
    cpfCnpj: '',
    birthDate: '',
    companyType: '',
    mobilePhone: '',
    income: '',
    address: '',
    addressNumber: '',
    complement: '',
    province: '',
    postalCode: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<OnboardResult | null>(null);
  const set = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));
  const isCompany = onlyDigits(form.cpfCnpj).length > 11;
  const status = account.data?.row?.status ?? null;
  const createdAt = account.data?.row?.created_at ? Date.parse(account.data.row.created_at) : NaN;
  // A reservation that never finished (the function died): sending the form again resumes it
  const stuck = status === 'creating' && Number.isFinite(createdAt) && account.data != null && account.data.at - createdAt > CREATING_RESUME_AFTER_MS;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const incomeCents = parseReaisToCents(form.income);
      if (incomeCents === null) throw new AppError('invalid_input', { message: 'Informe a renda ou o faturamento mensal em reais, por exemplo 3500,00.' });
      setResult(
        await activateReceiving({
          name: form.name,
          email: form.email,
          cpfCnpj: form.cpfCnpj,
          birthDate: isCompany ? undefined : form.birthDate,
          companyType: isCompany ? (form.companyType as (typeof COMPANY_TYPES)[number]['value']) : undefined,
          mobilePhone: form.mobilePhone,
          incomeCents,
          address: form.address,
          addressNumber: form.addressNumber,
          complement: form.complement,
          province: form.province,
          postalCode: form.postalCode,
        }),
      );
      account.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="section" className="scroll-mt-20">
      <SectionTitle id="recebimento">Recebimento dos clientes</SectionTitle>
      {account.loading && <p role="status">Consultando sua conta de recebimento…</p>}
      <ErrorAlert error={account.error} />
      {status && !stuck && ACCOUNT_TEXT[status] && <p className="text-sm text-gray-700">{ACCOUNT_TEXT[status]}</p>}
      {stuck && (
        <p className="text-sm text-gray-700 mb-3">
          A ativação anterior não terminou. Confira os dados e envie de novo para retomar de onde parou. A ativação é gratuita.
        </p>
      )}
      {!account.loading && !account.error && (status === null || stuck) && (
        <form onSubmit={submit} className="space-y-4" noValidate aria-label="Ativar recebimento">
          <p className="text-sm text-gray-600">
            Para receber pagamentos, o Work Easy cria a sua conta de recebimento no Asaas com os dados abaixo. Eles são usados só para abrir essa
            conta.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id="rec-nome" label="Nome completo ou razão social">
              <input id="rec-nome" className={inputClass} autoComplete="name" value={form.name} onChange={e => set('name', e.target.value)} />
            </Field>
            <Field id="rec-email" label="E-mail">
              <input id="rec-email" className={inputClass} type="email" autoComplete="email" value={form.email} onChange={e => set('email', e.target.value)} />
            </Field>
            <Field id="rec-documento" label="CPF ou CNPJ">
              <input id="rec-documento" className={inputClass} inputMode="numeric" autoComplete="off" value={form.cpfCnpj} onChange={e => set('cpfCnpj', e.target.value)} />
            </Field>
            {isCompany ? (
              <Field id="rec-tipo" label="Tipo da empresa">
                <select id="rec-tipo" className={inputClass} value={form.companyType} onChange={e => set('companyType', e.target.value)}>
                  <option value="">Escolha…</option>
                  {COMPANY_TYPES.map(item => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field id="rec-nascimento" label="Data de nascimento">
                <input id="rec-nascimento" className={inputClass} type="date" autoComplete="bday" value={form.birthDate} onChange={e => set('birthDate', e.target.value)} />
              </Field>
            )}
            <Field id="rec-celular" label="Celular com DDD">
              <input id="rec-celular" className={inputClass} type="tel" autoComplete="tel" value={form.mobilePhone} onChange={e => set('mobilePhone', e.target.value)} />
            </Field>
            <Field id="rec-renda" label="Renda ou faturamento mensal (R$)">
              <input id="rec-renda" className={inputClass} inputMode="decimal" value={form.income} onChange={e => set('income', e.target.value)} />
            </Field>
            <Field id="rec-cep" label="CEP">
              <input id="rec-cep" className={inputClass} inputMode="numeric" autoComplete="postal-code" value={form.postalCode} onChange={e => set('postalCode', e.target.value)} />
            </Field>
            <Field id="rec-endereco" label="Rua ou avenida">
              <input id="rec-endereco" className={inputClass} autoComplete="address-line1" value={form.address} onChange={e => set('address', e.target.value)} />
            </Field>
            <Field id="rec-numero" label="Número">
              <input id="rec-numero" className={inputClass} value={form.addressNumber} onChange={e => set('addressNumber', e.target.value)} />
            </Field>
            <Field id="rec-complemento" label="Complemento (opcional)">
              <input id="rec-complemento" className={inputClass} value={form.complement} onChange={e => set('complement', e.target.value)} />
            </Field>
            <Field id="rec-bairro" label="Bairro">
              <input id="rec-bairro" className={inputClass} autoComplete="address-level3" value={form.province} onChange={e => set('province', e.target.value)} />
            </Field>
          </div>
          <ErrorAlert error={error} />
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy ? 'Ativando…' : 'Ativar recebimento'}
          </button>
        </form>
      )}
      {result && (
        <p role="status" className="mt-3 text-sm text-gray-800">
          {result.message ?? (result.own_charges_enabled ? 'Recebimento ativado.' : `Conta criada (${result.status}). Use “Atualizar situação” para conferir.`)}
        </p>
      )}
    </Card>
  );
};

// ---- Page --------------------------------------------------------------------------------

const Content: React.FC = () => {
  const { provider, refresh } = useProvider();
  const location = useLocation();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (location.hash === '#recebimento') document.getElementById('recebimento')?.scrollIntoView?.();
  }, [location.hash]);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          Situação do cadastro: <strong>{PROVIDER_STATUS_LABELS[provider.status]}</strong>.
        </p>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            refresh();
            setVersion(current => current + 1);
          }}
        >
          Atualizar situação
        </button>
      </div>
      <ServiceCommissionSection providerId={provider.id} version={version} />
      <LegacyRenewal providerId={provider.id} version={version} />
      <ReceivingSection version={version} />
    </div>
  );
};

const Recebimentos: React.FC = () => (
  <ProPage title="Recebimentos e comissões">
    <Content />
  </ProPage>
);

export default Recebimentos;
