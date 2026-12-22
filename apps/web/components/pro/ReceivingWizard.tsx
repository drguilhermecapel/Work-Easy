import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { recebimento as t } from '../../copy/trabalho/ganhos';
import { currencySymbol, formatCents } from '../../lib/money';
import { formatPhoneBR, toE164BR } from '../../lib/phone';
import { todayInSaoPaulo } from '../../lib/timezone';
import { activateReceiving, type ReceivingAccountInput } from '../../services/proBilling';
import { onlyDigits, parseCpfCnpj, parseReaisToCents } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import Chips from '../ui/Chips';
import { simpleInput } from '../ui/classes';
import Field from '../ui/Field';
import { simpleScope } from '../ui/simpleScope';
import StepFlow from '../ui/StepFlow';

/** Who opens the receiving account; the screens name it only here. */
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
  const set = (key: keyof typeof form) => (value: string) => setForm(current => ({ ...current, [key]: value }));

  const digits = onlyDigits(form.cpfCnpj);
  const document = parseCpfCnpj(form.cpfCnpj);
  const isCompany = digits.length > 11;
  const name = isCompany ? form.companyName.trim() : account.name || form.name.trim();
  const email = account.email || form.email.trim();
  const phone = account.phone || form.phone;
  const band = BANDS.find(item => item.value === form.band);
  const incomeCents = band ? band.cents ?? parseReaisToCents(form.income) : null;

  const input = (id: string, key: keyof typeof form, label: string, props: React.ComponentProps<'input'> = {}, fieldError?: string | null) => (
    <Field id={`rec-${id}`} label={label} error={fieldError}>
      <input id={`rec-${id}`} className={simpleInput} value={form[key]} onChange={e => set(key)(e.target.value)} {...props} />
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
    <div className={simpleScope}>
      <StepFlow
        onExit={onExit}
        onFinish={finish}
        finishLabel={t.enviar}
        steps={[
          {
            id: 'voce',
            title: t.passos.voce,
            canContinue: document !== null && name.length >= 3 && email.includes('@') && toE164BR(phone) !== null && (isCompany ? form.companyType !== '' : form.birthDate !== ''),
            content: (
              <div className="space-y-5">
                <p className="text-base text-gray-700">{t.uso} {t.empresa(PROCESSOR)}</p>
                {input('documento', 'cpfCnpj', t.documento, { inputMode: 'numeric', autoComplete: 'off' }, !document && (digits.length === 11 || digits.length >= 14) ? t.documentoInvalido : null)}
                {isCompany ? (
                  <>
                    <Chips legend={t.tipo} options={COMPANY_TYPES} value={form.companyType || null} onChange={set('companyType')} />
                    {input('razao', 'companyName', t.razao, { autoComplete: 'organization', maxLength: 120 })}
                  </>
                ) : (
                  <>
                    {input('nascimento', 'birthDate', t.nascimento, { type: 'date', autoComplete: 'bday', max: todayInSaoPaulo() })}
                    {!account.name && input('nome', 'name', t.nome, { autoComplete: 'name', maxLength: 120 })}
                  </>
                )}
                {!account.email && input('email', 'email', t.email, { type: 'email', autoComplete: 'email' })}
                {!account.phone && input('celular', 'phone', t.celular, { type: 'tel', autoComplete: 'tel' })}
                {known.length > 0 && (
                  <div className="rounded-xl bg-gray-50 p-4 text-base text-gray-700">
                    <p className="font-semibold">{t.daConta}</p>
                    <ul className="break-words">{known.map(item => <li key={item}>{item}</li>)}</ul>
                    <Link to="/conta" className="inline-flex min-h-11 items-center text-primary underline">{t.corrigir}</Link>
                  </div>
                )}
              </div>
            ),
          },
          {
            id: 'endereco',
            title: t.passos.endereco,
            canContinue: onlyDigits(form.postalCode).length === 8 && form.address.trim().length >= 2 && form.addressNumber.trim() !== '' && form.province.trim().length >= 2,
            content: (
              <div className="space-y-4">
                {input('cep', 'postalCode', t.cep, { inputMode: 'numeric', autoComplete: 'postal-code' })}
                {input('endereco', 'address', t.rua, { autoComplete: 'address-line1', maxLength: 200 })}
                {input('numero', 'addressNumber', t.numero, { maxLength: 20 })}
                {input('complemento', 'complement', t.complemento, { autoComplete: 'address-line2', maxLength: 100 })}
                {input('bairro', 'province', t.bairro, { autoComplete: 'address-level3', maxLength: 100 })}
              </div>
            ),
          },
          {
            id: 'renda',
            title: t.passos.renda,
            canContinue: incomeCents !== null && incomeCents > 0,
            content: (
              <div className="space-y-4">
                <Chips legend={t.faixas} options={BANDS} value={form.band || null} onChange={set('band')} />
                {band && band.cents === null && input('renda', 'income', t.valor(currencySymbol()), { inputMode: 'decimal' })}
                {incomeCents !== null && <p role="status" className="text-base text-gray-700">{t.informar(formatCents(incomeCents))}</p>}
                <ErrorAlert error={error} />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};

export default ReceivingWizard;
