import React, { useRef, useState } from 'react';
import { pedidos } from '../../copy/trabalho/pedidos';
import { proposta } from '../../copy/trabalho/proposta';
import { simples } from '../../copy/trabalho/simples';
import { currencySymbol, formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { addDays, parseReaisToCents } from '../../services/proFormat';
import { MESSAGE_MAX } from '../../services/proMarketplace';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import Chips from '../ui/Chips';
import { simpleInput } from '../ui/classes';
import { simpleScope } from '../ui/simpleScope';
import Field from '../ui/Field';
import { fieldLook } from './fieldLook';
import MoreOptions from './MoreOptions';
import QuoteAssist from './QuoteAssist';
import { useFormFocus } from '../ui/useFormFocus';
import { useProposal, type ProposalProps } from './useProposal';

const t = simples.proposta;
const WHEN = [{ value: 'hoje', label: t.hoje }, { value: 'amanha', label: t.amanha }, { value: 'outro', label: t.outro }];

/** Plan QT-10: two answers, the price and when; the rest of the old form is under "Mais opções". */
const SimpleProposalForm: React.FC<ProposalProps> = props => {
  const { providerId, request, today, onCancel } = props;
  const form = useProposal(props, 'nova');
  const [when, setWhen] = useState<string | null>(null);
  const [day, setDay] = useState('');
  // How many times it was sent with something missing: from the first on, each mistake stays under its own field
  const [attempts, setAttempts] = useState(0);
  const root = useRef<HTMLFormElement>(null);
  const prefix = `prop-${request.id}`;

  useFormFocus(root, true, attempts);

  const cents = parseReaisToCents(form.price);
  const wrongPrice = !form.price.trim() || cents === 0 ? pedidos.faltaPreco : cents === null ? pedidos.precoErrado : null;
  const wrongWhen = when === null ? t.faltaQuando : null;
  const wrongDay = when === 'outro' && day < today ? t.faltaDia : null;
  const shown = (error: string | null) => (attempts > 0 ? error : null);
  // Read when it is sent: the screen may have been open since yesterday
  const availableFrom = () => (when === 'hoje' ? todayInSaoPaulo() : when === 'amanha' ? addDays(todayInSaoPaulo(), 1) : day);
  const submit = (event: React.FormEvent) => {
    if (!wrongPrice && !wrongWhen && !wrongDay) return void form.submit(event, availableFrom);
    event.preventDefault();
    setAttempts(count => count + 1);
  };

  return (
    <form ref={root} onSubmit={submit} className={`scroll-mt-20 space-y-5 border-t border-gray-100 pt-4 ${simpleScope}`} noValidate aria-label={pedidos.enviarPreco}>
      <Field id={`${prefix}-preco`} label={proposta.preco(currencySymbol())} hint={form.fee === null ? pedidos.tarifa : undefined} error={shown(wrongPrice)}>
        <input id={`${prefix}-preco`} className={fieldLook(shown(wrongPrice))} inputMode="decimal" placeholder="180,00" value={form.price} onChange={e => form.setPrice(e.target.value)} />
      </Field>
      {form.fee !== null && form.net !== null && (
        <div>
          <p className="text-xl font-bold text-gray-900">{pedidos.recebe(formatCents(form.net))}</p>
          <p className="text-base text-gray-600">{pedidos.comissao(formatCents(form.fee))}</p>
        </div>
      )}
      <Chips legend={t.quando} options={WHEN} value={when} onChange={setWhen} error={shown(wrongWhen)} />
      {when === 'outro' && (
        <Field id={`${prefix}-disponivel`} label={t.qualDia} error={shown(wrongDay)}>
          <input id={`${prefix}-disponivel`} type="date" min={today} className={fieldLook(shown(wrongDay))} value={day} onChange={e => setDay(e.target.value)} />
        </Field>
      )}
      <ErrorAlert error={form.error} />
      <Button type="submit" variant="simple" disabled={form.busy}>{form.busy ? proposta.enviando : pedidos.enviarPreco}</Button>
      <MoreOptions>
        <QuoteAssist providerId={providerId} request={request} onApply={form.apply} />
        <Field id={`${prefix}-mensagem`} label={proposta.mensagem} hint={pedidos.incluso}>
          <textarea id={`${prefix}-mensagem`} className={simpleInput} rows={3} maxLength={MESSAGE_MAX} value={form.message} onChange={e => form.setMessage(e.target.value)} />
        </Field>
        <Field id={`${prefix}-validade`} label={pedidos.valeAte}>
          <input id={`${prefix}-validade`} type="date" min={today} className={simpleInput} value={form.validUntil} onChange={e => form.setValidUntil(e.target.value)} />
        </Field>
      </MoreOptions>
      <LinkButton onClick={onCancel}>{proposta.cancelar}</LinkButton>
    </form>
  );
};

export default SimpleProposalForm;
