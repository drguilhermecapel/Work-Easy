import React, { useState } from 'react';
import { pedidos } from '../../copy/trabalho/pedidos';
import { proposta } from '../../copy/trabalho/proposta';
import { simples } from '../../copy/trabalho/simples';
import { AppError } from '../../lib/errors';
import { currencySymbol, formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { addDays } from '../../services/proFormat';
import { MESSAGE_MAX } from '../../services/proMarketplace';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import Chips from '../ui/Chips';
import { simpleInput } from '../ui/classes';
import { simpleScope } from '../ui/simpleScope';
import Field from '../ui/Field';
import MoreOptions from './MoreOptions';
import QuoteAssist from './QuoteAssist';
import { useProposal, type ProposalProps } from './useProposal';

const t = simples.proposta;
const WHEN = [{ value: 'hoje', label: t.hoje }, { value: 'amanha', label: t.amanha }, { value: 'outro', label: t.outro }];

/** Plan QT-10: two answers, the price and when; the rest of the old form is under "Mais opções". */
const SimpleProposalForm: React.FC<ProposalProps> = props => {
  const { providerId, request, today, onCancel } = props;
  const form = useProposal(props, 'nova');
  const [when, setWhen] = useState<string | null>(null);
  const [day, setDay] = useState('');
  const prefix = `prop-${request.id}`;

  // Read when it is sent: the screen may have been open since yesterday
  const availableFrom = () => {
    if (when === 'hoje') return todayInSaoPaulo();
    if (when === 'amanha') return addDays(todayInSaoPaulo(), 1);
    if (when === 'outro' && day) return day;
    throw new AppError('invalid_input', { message: when === 'outro' ? t.faltaDia : t.faltaQuando });
  };

  return (
    <form onSubmit={event => void form.submit(event, availableFrom)} className={`space-y-5 border-t border-gray-100 pt-4 ${simpleScope}`} noValidate aria-label={proposta.enviar}>
      <Field id={`${prefix}-preco`} label={proposta.preco(currencySymbol())}>
        <input id={`${prefix}-preco`} className={simpleInput} inputMode="decimal" placeholder="180,00" value={form.price} onChange={e => form.setPrice(e.target.value)} />
      </Field>
      {form.fee !== null && form.net !== null && (
        <div>
          <p className="text-xl font-bold text-gray-900">{pedidos.recebe(formatCents(form.net))}</p>
          <p className="text-base text-gray-600">{pedidos.comissao(formatCents(form.fee))}</p>
        </div>
      )}
      <Chips legend={t.quando} options={WHEN} value={when} onChange={setWhen} />
      {when === 'outro' && (
        <Field id={`${prefix}-disponivel`} label={t.qualDia}>
          <input id={`${prefix}-disponivel`} type="date" min={today} className={simpleInput} value={day} onChange={e => setDay(e.target.value)} />
        </Field>
      )}
      <MoreOptions>
        <QuoteAssist providerId={providerId} request={request} onApply={form.apply} />
        <Field id={`${prefix}-mensagem`} label={proposta.mensagem} hint={proposta.mensagemDica}>
          <textarea id={`${prefix}-mensagem`} className={simpleInput} rows={3} maxLength={MESSAGE_MAX} value={form.message} onChange={e => form.setMessage(e.target.value)} />
        </Field>
        <Field id={`${prefix}-validade`} label={proposta.validade}>
          <input id={`${prefix}-validade`} type="date" min={today} className={simpleInput} value={form.validUntil} onChange={e => form.setValidUntil(e.target.value)} />
        </Field>
      </MoreOptions>
      <ErrorAlert error={form.error} />
      <Button type="submit" variant="simple" disabled={form.busy}>{form.busy ? proposta.enviando : proposta.enviar}</Button>
      <LinkButton onClick={onCancel}>{proposta.cancelar}</LinkButton>
    </form>
  );
};

export default SimpleProposalForm;
