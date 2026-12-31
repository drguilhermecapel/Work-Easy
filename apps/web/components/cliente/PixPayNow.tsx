import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { pagamento as t } from '../../copy/cliente/pagamento';
import { AppError, errorAction } from '../../lib/errors';
import { focusOnMount } from '../../lib/focusOnMount';
import { trackStep } from '../../lib/journey';
import { isDateOnly } from '../../lib/timezone';
import { usePolling } from '../../lib/usePolling';
import type { BookingView } from '../../services/bookings';
import { createCharge, isPaid, listBookingPayments, type PaymentMethod, type PaymentRow } from '../../services/payments';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import ErrorAlert from '../ErrorAlert';
import AsaasFinancialNotice from '../AsaasFinancialNotice';
import FieldError from '../FieldError';
import { CopyButton } from '../pro/ui';
import { bookingNumber } from './clientBookingModel';
import { simpleInput, simpleLabel, simpleSecondaryButton } from '../ui/classes';

/** The open charge on screen, from payments-create or from the payments table. */
interface OpenCharge {
  method: PaymentRow['method'];
  pixPayload: string | null;
  qrBase64: string | null;
  invoiceUrl: string | null;
  dueDate: string | null;
}

// Only an https link to the payment page is opened; a QR code only if it is plain base64.
const safeUrl = (url: string | null): string | null => (url && /^https:\/\//i.test(url) ? url : null);
const safeQr = (value: string | null): string | null => (value && /^[A-Za-z0-9+/=\s]+$/.test(value) ? value.replace(/\s/g, '') : null);

const fromRow = (p: PaymentRow): OpenCharge => ({
  method: p.method,
  pixPayload: p.pix_payload,
  qrBase64: p.pix_qr_code,
  invoiceUrl: p.invoice_url,
  dueDate: p.due_date,
});

/** Checking for the payment: every 5 s while the code is on screen, every 30 s after 10 minutes. */
const POLL = { intervalMs: 5_000, slowAfterMs: 10 * 60_000, slowIntervalMs: 30_000 };

/**
 * Plan SC-09: paying a booking with Pix in one tap on the booking screen. The QR code and the copy-and-paste code
 * show right there, an open charge is shown again instead of a new one, and the screen moves on by itself when the
 * payment arrives (asaas-webhook marks it; this screen only reads). Card and boleto stay under "Outras formas de pagar".
 * payments-create and the webhook do not change.
 */
const PixPayNow: React.FC<{
  booking: Pick<BookingView, 'id' | 'price_cents'>;
  pending: PaymentRow | null;
  today: string;
  onPaid: () => void;
  /** The job already started: the charge on screen can be paid, and no other can be made. */
  onlyOpen?: boolean;
  /** platform_settings.escrow_enabled: the payment waits for the confirmation of the client (DD240). */
  kept?: boolean;
}> = ({ booking, pending, today, onPaid, onlyOpen = false, kept = false }) => {
  const id = useId();
  const usable = pending && !(pending.due_date && isDateOnly(pending.due_date) && pending.due_date < today) ? fromRow(pending) : null;
  const [charge, setCharge] = useState<OpenCharge | null>(usable);
  const [askDocument, setAskDocument] = useState(false);
  const [docNumber, setDocNumber] = useState('');
  // Paid without the number the server asked for: the button never goes pale, it says what is missing
  const [noNumber, setNoNumber] = useState(false);
  const numberField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (askDocument) numberField.current?.focus();
  }, [askDocument]);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notYet, setNotYet] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const sending = useRef(false);
  const measured = useRef(false);

  const pay = async (method: PaymentMethod) => {
    if (sending.current) return;
    if (askDocument && !docNumber.trim()) {
      setNoNumber(true);
      numberField.current?.focus();
      return;
    }
    sending.current = true;
    tapped.current = true;
    setBusy(true);
    setError(null);
    try {
      const created = await createCharge({ bookingId: booking.id, method, cpfCnpj: askDocument ? docNumber : undefined });
      setCharge({
        method: created.method,
        pixPayload: created.pix?.payload ?? null,
        qrBase64: created.pix?.qr_code_base64 ?? null,
        invoiceUrl: created.invoice_url,
        dueDate: created.due_date,
      });
      setAskDocument(false);
    } catch (err) {
      // The first time it is a question, not a mistake: the field opens with the focus in it
      const asking = err instanceof AppError && err.code === 'cpf_cnpj_required' && !askDocument;
      if (asking) setAskDocument(true);
      else setError(err);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const check = useCallback(async (byHand = false) => {
    if (byHand) setChecking(true);
    try {
      const rows = await listBookingPayments(booking.id);
      if (rows.some(p => isPaid(p) || p.status === 'held')) {
        if (!measured.current) trackStep('contratar', 'pago', 'done', { hasAccount: true });
        measured.current = true;
        // The booking page may fail to read again: while this screen is still here, the next check asks once more
        onPaid();
        return;
      }
      if (byHand) setNotYet(true);
    } catch (err) {
      if (byHand) setError(err);
    } finally {
      if (byHand) setChecking(false);
    }
  }, [booking.id, onPaid]);

  const shown = charge !== null;
  useEffect(() => {
    if (!shown) return;
    trackStep('contratar', 'qr', 'done', { hasAccount: true });
    trackStep('contratar', 'pago', 'start', { hasAccount: true });
  }, [shown]);

  usePolling(() => void check(), { enabled: charge !== null, ...POLL });

  // The tapped button goes away with the code: focus moves to the code's heading so it is announced
  const heading = useRef<HTMLHeadingElement>(null);
  const tapped = useRef(false);
  useEffect(() => {
    if (charge && tapped.current) heading.current?.focus();
  }, [charge]);

  const qr = safeQr(charge?.qrBase64 ?? null);
  const invoice = safeUrl(charge?.invoiceUrl ?? null);

  // The professional has no account to receive yet: the button would only say it again
  if (!charge && error instanceof AppError && error.detail === 'provider_payment_account_missing') {
    return <div ref={focusOnMount} tabIndex={-1} className="focus:outline-hidden"><AsaasFinancialNotice /><ErrorAlert error={error} /></div>;
  }

  return (
    <div className="space-y-4">
      <AsaasFinancialNotice />
      <div className="space-y-1 text-base text-gray-700">
        {/* An open charge keeps the way it was made with */}
        <p>{(pending?.escrow ?? kept) ? t.destinoRetido : t.destino}</p>
        <p>
          {t.devolucao(bookingNumber(booking.id))}{' '}
          <Link to="/sac" className="text-primary underline">{t.sac}</Link>
        </p>
      </div>

      {charge && charge.method === 'pix' && (charge.pixPayload || qr) ? (
        <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50 p-4">
          <h3 ref={heading} tabIndex={-1} className="text-lg font-bold text-gray-900 focus:outline-none">{t.qrTitulo}</h3>
          <p className="text-base text-gray-700">{t.qrTexto}</p>
          {qr && (
            <img src={`data:image/png;base64,${qr}`} alt={t.qrAlt} width={208} height={208} className="w-52 h-52 bg-white border border-gray-200 rounded-lg p-1" />
          )}
          {charge.pixPayload && (
            <div className="space-y-2">
              <label htmlFor={`${id}-pix`} className={simpleLabel}>{t.copiaCola}</label>
              <textarea id={`${id}-pix`} readOnly rows={3} value={charge.pixPayload} className={`${simpleInput} font-mono`} onFocus={e => e.currentTarget.select()} />
              <CopyButton text={charge.pixPayload} label={t.copiar} />
            </div>
          )}
          <p role="status" className="text-base text-gray-700">{notYet ? t.aindaNao : t.esperando}</p>
          <LinkButton onClick={() => void check(true)} disabled={checking}>
            {checking ? t.verificando : t.verificar}
          </LinkButton>
        </div>
      ) : charge ? (
        <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50 p-4">
          {charge.method === 'pix' && <p className="text-base text-gray-700">{t.semCodigo}</p>}
          {invoice && (
            <a href={invoice} target="_blank" rel="noopener noreferrer" className={`${simpleSecondaryButton} gap-2`}>
              <ExternalLink size={20} aria-hidden="true" /> {t.abrirPagina}
            </a>
          )}
          <p role="status" className="text-base text-gray-700">{notYet ? t.aindaNao : t.esperando}</p>
          <LinkButton onClick={() => void check(true)} disabled={checking}>
            {checking ? t.verificando : t.verificar}
          </LinkButton>
          {!onlyOpen && charge.method !== 'pix' && (
            <>
              <p className="text-base text-gray-700">{t.trocarPix}</p>
              <Button type="button" variant="simple" onClick={() => void pay('pix')} disabled={busy}>
                {busy ? t.gerando : t.pagar}
              </Button>
            </>
          )}
        </div>
      ) : (
        <>
          {askDocument && (
            <div>
              <label htmlFor={`${id}-documento`} className={simpleLabel}>{t.documentoTitulo}</label>
              <p id={`${id}-documento-ajuda`} className="text-base text-gray-600 mb-2">{t.documentoTexto}</p>
              <input
                ref={numberField}
                id={`${id}-documento`}
                inputMode="numeric"
                autoComplete="off"
                className={simpleInput}
                value={docNumber}
                aria-invalid={noNumber ? true : undefined}
                aria-describedby={`${id}-documento-ajuda${noNumber ? ` ${id}-documento-erro` : ''}`}
                onChange={e => {
                  setDocNumber(e.target.value);
                  setNoNumber(false);
                }}
              />
              {noNumber && <FieldError id={`${id}-documento-erro`}>{t.documentoFalta}</FieldError>}
            </div>
          )}
          <Button type="button" variant="simple" onClick={() => void pay('pix')} disabled={busy}>
            {busy ? t.gerando : t.pagar}
          </Button>
        </>
      )}

      <ErrorAlert error={error} withAction={errorAction(error) === 'human'} />
      {error instanceof AppError && error.code === 'profile_incomplete' && (
        <Link to="/conta" className="text-base text-primary underline">{t.minhaConta}</Link>
      )}

      {!onlyOpen && (!charge || charge.method === 'pix') && (
        <div className="space-y-2">
          <LinkButton onClick={() => setMore(!more)} aria-expanded={more} aria-controls={`${id}-mais`}>{t.maisOpcoes}</LinkButton>
          {more && (
            <div id={`${id}-mais`} className="space-y-2">
              <p className="text-base text-gray-600">{t.outraPagina}</p>
              <Button type="button" variant="simpleSecondary" disabled={busy} onClick={() => void pay('credit_card')}>{t.cartao}</Button>
              <Button type="button" variant="simpleSecondary" disabled={busy} onClick={() => void pay('boleto')}>{t.boleto}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PixPayNow;
