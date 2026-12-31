import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { receber as t } from '../../copy/trabalho/receber';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { getPayoutSummary, isOpen, PIX_KEY_TYPES, requestPayout, savePixKey, type PayoutSummary, type PixKeyType } from '../../services/payout';
import ErrorAlert from '../ErrorAlert';
import AsaasFinancialNotice from '../AsaasFinancialNotice';
import PageStatus from '../PageStatus';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import { cardClassRoomy, simpleInput, simpleSecondaryButton } from '../ui/classes';
import Field from '../ui/Field';
import LinkButton from '../ui/LinkButton';
import { useFormFocus } from '../ui/useFormFocus';

const INPUT: Record<PixKeyType, React.ComponentProps<'input'>> = {
  cpf: { inputMode: 'numeric' },
  cnpj: { inputMode: 'numeric' },
  phone: { type: 'tel', inputMode: 'tel' },
  email: { type: 'email', inputMode: 'email' },
  random: {},
};

export const KeyForm: React.FC<{ onSaved: (next: PayoutSummary) => void; onExit: () => void }> = ({ onSaved, onExit }) => {
  const [type, setType] = useState<PixKeyType | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const invalid = (error as { code?: string } | null)?.code === 'invalid_input';
  // Taps on the button with something missing: it never goes pale, it says what is missing and takes the person there
  const [attempts, setAttempts] = useState(0);
  const root = useRef<HTMLFormElement>(null);
  useFormFocus(root, false, attempts);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!type || !value.trim()) return setAttempts(count => count + 1);
    setBusy(true);
    setError(null);
    try {
      onSaved(await savePixKey(type, value.trim()));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <form ref={root} onSubmit={event => void save(event)} className="space-y-4">
      <AsaasFinancialNotice />
      <h3 className="text-lg font-bold text-gray-800">{t.chave.titulo}</h3>
      <Chips
        legend={t.chave.tipo}
        value={type}
        error={attempts > 0 && !type ? t.chave.faltaTipo : null}
        options={PIX_KEY_TYPES.map(item => ({ value: item, label: t.chave.tipos[item] }))}
        onChange={next => { setType(next as PixKeyType); setValue(''); setError(null); setAttempts(0); }}
      />
      {type && (
        <Field id="chave-pix" label={t.chave.campo} error={invalid ? t.chave.invalida : attempts > 0 && !value.trim() ? t.chave.falta : null}>
          <input key={type} id="chave-pix" className={simpleInput} autoComplete="off" value={value} onChange={e => setValue(e.target.value)} {...INPUT[type]} />
        </Field>
      )}
      <p className="text-base text-gray-600">{t.chave.aviso}</p>
      {!invalid && <ErrorAlert error={error} />}
      <Button type="submit" variant="simple" disabled={busy}>{t.chave.guardar}</Button>
      <Button variant="simpleSecondary" disabled={busy} onClick={onExit}>{t.voltar}</Button>
    </form>
  );
};

/** DD240: what waits for the client, what is on its way and what was sent, without anything to tap but the key. */
const AutomaticPart: React.FC<{ automatic: NonNullable<PayoutSummary['automatic']>; mask: string }> = ({ automatic: { waiting_cents, released_cents, last }, mask }) => (
  <div className="space-y-2 text-base text-gray-800">
    <h2 id="pix-sozinho" className="text-lg font-bold text-gray-800">{t.sozinho.titulo}</h2>
    <p>{t.sozinho.texto(mask)}</p>
    <div role="status" className="space-y-2">
      {waiting_cents > 0 && <p>{t.sozinho.esperando(formatCents(waiting_cents))}</p>}
      {released_cents > 0 && <p>{t.sozinho.confirmado(formatCents(released_cents))}</p>}
      {last?.status === 'paid' && last.finished_at && (
        <p className="text-green-700">{t.sozinho.enviado(formatCents(last.amount_cents), last.key_mask, formatDateBR(last.finished_at))}</p>
      )}
      {last?.status === 'failed' && (
        <>
          <p className="font-semibold text-red-700">{last.failure_reason === 'key' ? t.sozinho.chaveRecusada : t.sozinho.falhou}</p>
          {last.failure_reason !== 'key' && <Link to="/sac" className={simpleSecondaryButton}>{t.ajuda}</Link>}
        </>
      )}
    </div>
  </div>
);

/** Plan QT-12: what is free in the receiving account and one button that sends it to the person's Pix key. */
const PayoutCard: React.FC = () => {
  const loaded = useAsync(getPayoutSummary, 'saldo');
  // What a tap brought holds until a newer read arrives
  const [answered, setAnswered] = useState<{ summary: PayoutSummary; after: PayoutSummary | undefined } | null>(null);
  const [step, setStep] = useState<'closed' | 'key' | 'confirm'>('closed');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // One request per confirmation, kept until the server answers: a tap that got no answer repeats the same one
  const requestId = useRef<string | null>(null);
  const sending = useRef(false);
  const data = answered && answered.after === loaded.data ? answered.summary : loaded.data;
  usePolling(loaded.reload, { enabled: isOpen(data?.last ?? null) && !busy, intervalMs: 10_000, slowIntervalMs: 60_000 });

  if (!data) return loaded.error ? <ErrorAlert error={loaded.error} withAction onRetry={loaded.reload} /> : <PageStatus />;
  const { last, key, automatic } = data;
  // Nothing to take out by hand: the money goes by itself
  const alone = automatic !== null && data.available_cents === 0 && data.held_cents === 0 && last === null;
  const open = isOpen(last);
  const waiting = key !== null && !key.ready;
  const amount = formatCents(data.available_cents);

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    requestId.current ??= crypto.randomUUID();
    try {
      setAnswered({ summary: await requestPayout(requestId.current), after: loaded.data });
      requestId.current = null;
      setStep('closed');
    } catch (err) {
      setError(err);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={alone && key ? 'pix-sozinho' : 'receber-pix'} className={`${cardClassRoomy} space-y-4`}>
      {step !== 'key' && <AsaasFinancialNotice />}
      {automatic && key && <AutomaticPart automatic={automatic} mask={key.mask} />}
      {!alone && (
        <div>
          <h2 id="receber-pix" className="text-base text-gray-600">{t.titulo}</h2>
          <p className="text-2xl font-bold text-gray-900">{amount}</p>
          {data.held_cents > 0 && <p className="text-base text-gray-700">{t.guardado(formatCents(data.held_cents))}</p>}
        </div>
      )}
      {last && (
        <div role="status" className="space-y-3 text-base text-gray-800">
          {open && <p>{t.andamento(formatCents(last.amount_cents), last.key_mask)}</p>}
          {last.status === 'paid' && last.finished_at && (
            <p className="text-green-700">{t.pago(formatCents(last.amount_cents - (last.fee_cents ?? 0)), last.key_mask, formatDateBR(last.finished_at))}</p>
          )}
          {last.status === 'failed' && last.failure_reason && (
            <>
              <p className="font-semibold text-red-700">{t.falhou[last.failure_reason]}</p>
              <Link to="/sac" className={simpleSecondaryButton}>{t.ajuda}</Link>
            </>
          )}
        </div>
      )}
      {step === 'key' ? (
        <KeyForm
          onExit={() => setStep('closed')}
          onSaved={next => {
            setAnswered({ summary: next, after: loaded.data });
            setStep(next.key?.ready && next.available_cents >= MINIMUM_CENTS && !isOpen(next.last) ? 'confirm' : 'closed');
          }}
        />
      ) : step === 'confirm' && key ? (
        <div className="space-y-3">
          <h3 className="text-lg font-bold text-gray-800">{t.confira}</h3>
          <p className="text-base text-gray-800">{t.vai(amount, key.mask)}</p>
          <p className="text-base text-gray-600">{t.tarifa}</p>
          <ErrorAlert error={error} />
          <Button variant="simple" disabled={busy} onClick={() => void send()}>{t.confirmar(amount)}</Button>
          <Button variant="simpleSecondary" disabled={busy} onClick={() => setStep('closed')}>{t.voltar}</Button>
        </div>
      ) : (
        <>
          {waiting && key && <p className="text-base text-gray-700">{t.chave.espera(formatDateBR(key.usable_at))}</p>}
          {!alone && data.available_cents < MINIMUM_CENTS && !open && <p className="text-base text-gray-700">{t.nada}</p>}
          {data.available_cents >= MINIMUM_CENTS && !open && !waiting && (
            <Button variant="simple" onClick={() => { setError(null); setStep(key ? 'confirm' : 'key'); }}>{t.botao}</Button>
          )}
          {key && !open && <LinkButton onClick={() => setStep('key')}>{t.trocar}</LinkButton>}
        </>
      )}
    </section>
  );
};

/** The same floor payout_start has. */
const MINIMUM_CENTS = 100;

export default PayoutCard;
