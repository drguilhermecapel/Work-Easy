import React, { useId, useRef, useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { ADDRESS_LIMITS, setBookingAddress, type BookingAddress, type BookingAddressInput } from '../../services/bookings';
import Button from '../ui/Button';
import ErrorAlert from '../ErrorAlert';
import FieldError from '../FieldError';
import { simpleInput, simpleLabel } from '../ui/classes';
import { useFormFocus } from '../ui/useFormFocus';

const EMPTY: BookingAddressInput = { street: '', number: '', complement: '', reference: '' };

/** What was typed and not sent, for who touches the bar by mistake and comes back. Only while the page is open: it is an address. */
const unsent = new Map<string, BookingAddressInput>();

/**
 * Plan SC-08: "Qual o endereço?", asked once right after the accept and editable until the job starts. Saved with
 * set_booking_address; the provider reads it only while the job is on (public.booking_address).
 */
const BookingAddressSheet: React.FC<{
  bookingId: string;
  initial?: BookingAddress | null;
  onSaved: (address: BookingAddressInput) => void;
  onSkip?: () => void;
}> = ({ bookingId, initial, onSaved, onSkip }) => {
  const id = useId();
  const [form, setForm] = useState<BookingAddressInput>(initial ? { ...EMPTY, ...initial } : unsent.get(bookingId) ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const sending = useRef(false);
  // Taps on "Salvar" with something missing: the button never goes pale, it says what is missing and takes her there
  const [attempts, setAttempts] = useState(0);
  const root = useRef<HTMLFormElement>(null);
  useFormFocus(root, false, attempts);
  const missing: Partial<Record<keyof BookingAddressInput, string>> = {
    ...(form.street.trim().length < 3 ? { street: t.faltaRua } : {}),
    ...(form.number.trim() ? {} : { number: t.faltaNumero }),
  };

  const field = (key: keyof BookingAddressInput, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const wrong = attempts > 0 ? missing[key] : undefined;
    return (
      <div>
        <label htmlFor={`${id}-${key}`} className={simpleLabel}>{label}</label>
        <input
          id={`${id}-${key}`}
          className={simpleInput}
          value={form[key] ?? ''}
          maxLength={ADDRESS_LIMITS[key]}
          aria-invalid={wrong ? true : undefined}
          aria-describedby={wrong ? `${id}-${key}-erro` : undefined}
          onChange={e => {
            const next = { ...form, [key]: e.target.value };
            setForm(next);
            if (!initial) unsent.set(bookingId, next);
          }}
          {...extra}
        />
        {wrong && <FieldError id={`${id}-${key}-erro`}>{wrong}</FieldError>}
      </div>
    );
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    if (missing.street || missing.number) return setAttempts(count => count + 1);
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await setBookingAddress(bookingId, form);
      unsent.delete(bookingId);
      onSaved(form);
    } catch (err) {
      setError(err);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <form ref={root} onSubmit={submit} className="space-y-4" noValidate aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="text-lg font-bold text-gray-900">{t.enderecoTitulo}</h2>
      <p className="text-base text-gray-600">{t.enderecoTexto}</p>
      {field('street', t.rua, { autoComplete: 'address-line1', required: true })}
      {/* Not the keyboard of digits: "120 A" and "s/n" are numbers of a house too */}
      {field('number', t.numero, { required: true })}
      {field('complement', t.complemento, { autoComplete: 'address-line2' })}
      {field('reference', t.referencia)}
      <ErrorAlert error={error} />
      <Button type="submit" variant="simple" disabled={busy}>
        {busy ? t.salvando : t.salvar}
      </Button>
      {onSkip && (
        <Button type="button" variant="simpleSecondary" onClick={onSkip} disabled={busy}>
          {initial ? t.voltar : t.depois}
        </Button>
      )}
    </form>
  );
};

export default BookingAddressSheet;
