import React, { useId, useRef, useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { ADDRESS_LIMITS, setBookingAddress, type BookingAddress, type BookingAddressInput } from '../../services/bookings';
import Button from '../ui/Button';
import ErrorAlert from '../ErrorAlert';
import { simpleInput, simpleLabel } from '../ui/classes';

const EMPTY: BookingAddressInput = { street: '', number: '', complement: '', reference: '' };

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
  const [form, setForm] = useState<BookingAddressInput>(initial ? { ...EMPTY, ...initial } : EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const sending = useRef(false);
  const ready = form.street.trim().length >= 3 && form.number.trim().length > 0;

  const field = (key: keyof BookingAddressInput, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`${id}-${key}`} className={simpleLabel}>{label}</label>
      <input
        id={`${id}-${key}`}
        className={simpleInput}
        value={form[key] ?? ''}
        maxLength={ADDRESS_LIMITS[key]}
        onChange={e => setForm({ ...form, [key]: e.target.value })}
        {...extra}
      />
    </div>
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await setBookingAddress(bookingId, form);
      onSaved(form);
    } catch (err) {
      setError(err);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="text-lg font-bold text-gray-900">{t.enderecoTitulo}</h2>
      <p className="text-base text-gray-600">{t.enderecoTexto}</p>
      {field('street', t.rua, { autoComplete: 'address-line1', required: true })}
      {field('number', t.numero, { inputMode: 'numeric', required: true })}
      {field('complement', t.complemento, { autoComplete: 'address-line2' })}
      {field('reference', t.referencia)}
      <ErrorAlert error={error} />
      <Button type="submit" variant="simple" disabled={!ready || busy}>
        {busy ? t.salvando : t.salvar}
      </Button>
      {onSkip && (
        <Button type="button" variant="simpleSecondary" onClick={onSkip} disabled={busy}>
          {t.depois}
        </Button>
      )}
    </form>
  );
};

export default BookingAddressSheet;
