import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { recebimento as t } from '../../copy/trabalho/ganhos';
import { currencySymbol, formatCents } from '../../lib/money';
import { formatPhoneBR, toE164BR } from '../../lib/phone';
import { todayInSaoPaulo } from '../../lib/timezone';
import { activateReceiving, type ReceivingAccountInput } from '../../services/proBilling';
import { onlyDigits, parseCpfCnpj, parseReaisToCents } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import AsaasFinancialNotice from '../AsaasFinancialNotice';
import Chips from '../ui/Chips';
import Field from '../ui/Field';
import { simpleScope } from '../ui/simpleScope';
import StepFlow from '../ui/StepFlow';
import { fieldLook } from './fieldLook';
import { useFormFocus } from '../ui/useFormFocus';

/** Who opens the receiving account. */
const PROCESSOR = 'Asaas';

const money = (reais: number) => formatCents(reais * 100);
/** The middle of the band is what goes in the form, and the screen says so. Above the last one the person types it. */
const BANDS = [
  { value: 'a', label: t.ate(money(1500)), cents: 150_000 },
  { value: 'b', label: t.entre(money(1500), money(3000)), cents: 225_000 },
  { value: 'c', label: t.entre(money(3000), money(5000)), cents: 400_000 },
  { value: 'd', label: t.entre(money(5000), money(10_000)), cents: 750_000 },
  { value: 'mais', label: t.mais(money(10_000)), cents: null },
];
const COMPANY_TYPES = (['MEI', 'INDIVIDUAL', 'LIMITED', 'ASSOCIATION'] as const).map(value => ({ value, label: t.tipos[value] }));

/**
 * The fields of one screen. "Continuar" too early: each empty answer says so under itself and the first one takes the
 * focus, besides the sentence that StepFlow shows above the button. `sent` counts the taps on "Continuar".
 */
const Answers: React.FC<{ sent: number; children: (tried: boolean) => React.ReactNode }> = ({ sent, children }) => {
  const root = useRef<HTMLDivElement>(null);
  // Every screen is drawn anew: the taps from before it were on another one
  const [before] = useState(sent);
  useFormFocus(root, false, sent - before);
  return <div ref={root} className="space-y-5">{children(sent > before)}</div>;
};

/**
 * Plan QT-11: the same data asaas-onboard always asked for, in three steps and only when there is money to come. Name,
 * e-mail and phone come from the account. Nothing is kept on the device: it is tax data.
 */
const ReceivingWizard: React.FC<{ onDone: () => void; onExit: () => void }> = ({ onDone, onExit }) => {
  const auth = useAuth();
  const account = {
    name: auth.profile?.full_name?.trim() ?? '',
    email: auth.authUser?.email ?? '',
    phone: toE164BR(auth.profile?.phone ?? '') ?? '',
  };
  const [form, setForm] = useState({
    name: '', email: '', phone: '', cpfCnpj: '', birthDate: '', companyType: '', companyName: '',
    postalCode: '', address: '', addressNumber: '', complement: '', province: '', band: '', income: '',
  });
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  // The questions take the place of the page of the earnings: the first one is read right away
  useEffect(() => root.current?.querySelector('h2')?.focus(), []);
  const set = (key: keyof typeof form) => (value: string) => setForm(current => ({ ...current, [key]: value }));

  const digits = onlyDigits(form.cpfCnpj);
  const document = parseCpfCnpj(form.cpfCnpj);
  const isCompany = digits.length > 11;
  const name = isCompany ? form.companyName.trim() : account.name || form.name.trim();
  const email = account.email || form.email.trim();
  const phone = account.phone || form.phone;
  const band = BANDS.find(item => item.value === form.band);
  const incomeCents = band ? band.cents ?? parseReaisToCents(form.income) : null;

  /** What is missing or wrong in each answer, by the id of its field; the ones not asked are never missing. */
  const wrong = {
    documento: document ? null : digits ? t.documentoInvalido : t.faltas.documento,
    tipo: !isCompany || form.companyType ? null : t.faltaOpcao,
    razao: !isCompany || name.length >= 3 ? null : t.faltas.razao,
    nascimento: isCompany || form.birthDate ? null : t.faltas.nascimento,
    nome: isCompany || name.length >= 3 ? null : t.faltas.nome,
    email: email.includes('@') ? null : t.faltas.email,
    celular: toE164BR(phone) ? null : t.faltas.celular,
    cep: onlyDigits(form.postalCode).length === 8 ? null : t.faltas.cep,
    endereco: form.address.trim().length >= 2 ? null : t.faltas.rua,
    numero: form.addressNumber.trim() ? null : t.faltas.numero,
    complemento: null,
    bairro: form.province.trim().length >= 2 ? null : t.faltas.bairro,
    faixa: band ? null : t.faltaOpcao,
    renda: !band || incomeCents ? null : t.faltas.valor,
  };
  /** The answers of one screen, in the order they are read: the first one missing is said above "Continuar". */
  const answers = (...ids: (keyof typeof wrong)[]) => {
    const missing = ids.map(id => wrong[id]).find(text => text !== null);
    return { canContinue: missing === undefined, missing };
  };
  const input = (tried: boolean, id: keyof typeof wrong, key: keyof typeof form, label: string, props: React.ComponentProps<'input'> = {}) => (
    <Field id={`rec-${id}`} label={label} error={tried ? wrong[id] : null}>
      <input id={`rec-${id}`} className={fieldLook(tried ? wrong[id] : null)} value={form[key]} onChange={e => set(key)(e.target.value)} {...props} />
    </Field>
  );

  const finish = async () => {
    setError(null);
    try {
      const data: ReceivingAccountInput = {
        name,
        email,
        cpfCnpj: form.cpfCnpj,
        birthDate: isCompany ? undefined : form.birthDate,
        companyType: isCompany ? (form.companyType as ReceivingAccountInput['companyType']) : undefined,
        mobilePhone: phone,
        incomeCents: incomeCents ?? 0,
        address: form.address,
        addressNumber: form.addressNumber,
        complement: form.complement,
        province: form.province,
        postalCode: form.postalCode,
      };
      await activateReceiving(data);
      onDone();
    } catch (err) {
      setError(err);
    }
  };

  const known = [account.name && !isCompany ? account.name : '', account.email, account.phone ? formatPhoneBR(account.phone) : ''].filter(Boolean);
  return (
    <div ref={root} className={simpleScope} onSubmit={() => setSent(count => count + 1)}>
      <AsaasFinancialNotice />
      <StepFlow
        onExit={onExit}
        onFinish={finish}
        finishLabel={t.enviar}
        steps={[
          {
            id: 'voce',
            title: t.passos.voce,
            ...answers('documento', 'tipo', 'razao', 'nascimento', 'nome', 'email', 'celular'),
            content: (
              <Answers sent={sent}>
                {tried => (
                  <>
                    <p className="text-base text-gray-700">{t.uso} {t.empresa(PROCESSOR)}</p>
                    {/* A complete number that is wrong is said while it is typed */}
                    {input(tried || digits.length === 11 || digits.length >= 14, 'documento', 'cpfCnpj', t.documento, { inputMode: 'numeric', autoComplete: 'off' })}
                    {isCompany ? (
                      <>
                        <Chips
                          legend={t.tipo}
                          options={COMPANY_TYPES}
                          value={form.companyType || null}
                          onChange={set('companyType')}
                          error={tried ? wrong.tipo : null}
                        />
                        {input(tried, 'razao', 'companyName', t.razao, { autoComplete: 'organization', maxLength: 120 })}
                      </>
                    ) : (
                      <>
                        {input(tried, 'nascimento', 'birthDate', t.nascimento, { type: 'date', autoComplete: 'bday', max: todayInSaoPaulo() })}
                        {!account.name && input(tried, 'nome', 'name', t.nome, { autoComplete: 'name', maxLength: 120 })}
                      </>
                    )}
                    {!account.email && input(tried, 'email', 'email', t.email, { type: 'email', autoComplete: 'email' })}
                    {!account.phone && input(tried, 'celular', 'phone', t.celular, { type: 'tel', autoComplete: 'tel' })}
                    {known.length > 0 && (
                      <div className="rounded-xl bg-gray-50 p-4 text-base text-gray-700">
                        <p className="font-semibold">{t.daConta}</p>
                        <ul className="break-words">{known.map(item => <li key={item}>{item}</li>)}</ul>
                        <Link to="/conta" className="inline-flex min-h-11 items-center text-primary underline">{t.corrigir}</Link>
                      </div>
                    )}
                  </>
                )}
              </Answers>
            ),
          },
          {
            id: 'endereco',
            title: t.passos.endereco,
            ...answers('cep', 'endereco', 'numero', 'bairro'),
            content: (
              <Answers sent={sent}>
                {tried => (
                  <>
                    {input(tried, 'cep', 'postalCode', t.cep, { inputMode: 'numeric', autoComplete: 'postal-code' })}
                    {input(tried, 'endereco', 'address', t.rua, { autoComplete: 'address-line1', maxLength: 200 })}
                    {input(tried, 'numero', 'addressNumber', t.numero, { maxLength: 20 })}
                    {input(tried, 'complemento', 'complement', t.complemento, { autoComplete: 'address-line2', maxLength: 100 })}
                    {input(tried, 'bairro', 'province', t.bairro, { autoComplete: 'address-level3', maxLength: 100 })}
                  </>
                )}
              </Answers>
            ),
          },
          {
            id: 'renda',
            title: t.passos.renda,
            ...answers('faixa', 'renda'),
            content: (
              <Answers sent={sent}>
                {tried => (
                  <>
                    <Chips legend={t.faixas} options={BANDS} value={form.band || null} onChange={set('band')} />
                    {band && band.cents === null && input(tried, 'renda', 'income', t.valor(currencySymbol()), { inputMode: 'decimal' })}
                    {incomeCents !== null && <p role="status" className="text-base text-gray-700">{t.informar(formatCents(incomeCents))}</p>}
                    <ErrorAlert error={error} />
                  </>
                )}
              </Answers>
            ),
          },
        ]}
      />
    </div>
  );
};

export default ReceivingWizard;
