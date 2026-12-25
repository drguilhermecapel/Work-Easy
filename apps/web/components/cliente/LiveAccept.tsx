import React, { useEffect, useId, useRef, useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { useAuth } from '../../contexts/AuthContext';
import { toAppError } from '../../lib/errors';
import { focusOnMount } from '../../lib/focusOnMount';
import { trackStep } from '../../lib/journey';
import { toE164BR } from '../../lib/phone';
import type { Period } from '../../lib/tstzrange';
import { updateProfile } from '../../services/account';
import { acceptProposal, type ProposalWithProvider } from '../../services/requests';
import type { RequestRow } from '../../services/types';
import Button from '../ui/Button';
import ErrorAlert from '../ErrorAlert';
import { simpleInput, simpleLabel } from '../ui/classes';
import SlotPicker from './SlotPicker';
import { startDay } from './slotPickerModel';

/**
 * Plan SC-08: choosing a provider's answer in the new journey. One tap on a free time accepts the proposal
 * (accept_proposal is unchanged); a client without a phone on the account types it once here first.
 */
const LiveAccept: React.FC<{
  proposal: Pick<ProposalWithProvider, 'id' | 'provider_id' | 'available_from'>;
  request: Pick<RequestRow, 'wanted_day'>;
  onAccepted: (bookingId: string | null) => void;
  onCancel: () => void;
}> = ({ proposal, request, onAccepted, onCancel }) => {
  const auth = useAuth();
  const id = useId();
  const needsPhone = auth.mode === 'backend' && !auth.profile?.phone;
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  const phoneField = useRef<HTMLInputElement>(null);
  useEffect(() => trackStep('contratar', 'horario', 'start', { hasAccount: true, uiVersion: 'nova' }), []);
  // A second tap while the first is on its way must not accept twice
  const sending = useRef(false);

  const wanted = [request.wanted_day, proposal.available_from].filter((d): d is string => !!d).sort().pop();
  const fromDay = startDay(wanted);

  const pick = async (period: Period) => {
    if (sending.current) return;
    setError(null);
    let typed: string | null = null;
    if (needsPhone) {
      typed = toE164BR(phone);
      if (!typed) {
        setPhoneError(t.telefoneInvalido);
        phoneField.current?.focus();
        return;
      }
    }
    sending.current = true;
    setBusy(true);
    try {
      if (typed && auth.mode === 'backend' && auth.authUser) {
        await updateProfile(auth.authUser.id, { phone: typed });
        auth.refreshProfile();
      }
      const booking = await acceptProposal(proposal.id, period);
      trackStep('contratar', 'horario', 'done', { hasAccount: true, uiVersion: 'nova' });
      onAccepted(booking);
    } catch (err) {
      setError(err);
      if (toAppError(err).code === 'slot_unavailable') setRound(count => count + 1);
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-4 border-t border-gray-100 pt-4">
      <h3 ref={focusOnMount} tabIndex={-1} className="text-lg font-bold text-gray-900 focus:outline-hidden">
        {t.quando}
      </h3>
      {needsPhone && (
        <div>
          <label htmlFor={`${id}-telefone`} className={simpleLabel}>{t.telefoneTitulo}</label>
          <p id={`${id}-telefone-ajuda`} className="text-base text-gray-600 mb-2">{t.telefoneTexto}</p>
          <input
            ref={phoneField}
            id={`${id}-telefone`}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className={simpleInput}
            value={phone}
            aria-describedby={`${id}-telefone-ajuda${phoneError ? ` ${id}-telefone-erro` : ''}`}
            aria-invalid={phoneError ? true : undefined}
            onChange={e => {
              setPhone(e.target.value);
              setPhoneError(null);
            }}
          />
          {phoneError && <p id={`${id}-telefone-erro`} className="text-base text-red-700 mt-1">{phoneError}</p>}
        </div>
      )}
      {/* Above the hours and with the focus: below them it would be written under the bar of the phone */}
      {error != null && (
        <div ref={focusOnMount} tabIndex={-1} className="focus:outline-hidden">
          <ErrorAlert error={error} />
        </div>
      )}
      <p className="text-base text-gray-600">{t.toqueAceita}</p>
      <SlotPicker providerId={proposal.provider_id} fromDay={fromDay} disabled={busy} onPick={pick} round={round} />
      {busy && <p role="status" className="text-base text-gray-700">{t.aceitando}</p>}
      <Button type="button" variant="simpleSecondary" onClick={onCancel} disabled={busy}>
        {t.voltar}
      </Button>
    </div>
  );
};

export default LiveAccept;
