import React from 'react';
import { Link } from 'react-router-dom';
import { combinado as t } from '../../copy/cliente/combinado';
import { simples } from '../../copy/trabalho/simples';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { AGREED_STATUSES, getBookingAddress, getCounterpartPhone } from '../../services/bookings';
import { formatPeriodBR } from '../../services/proFormat';
import { ContactLinks } from '../cliente/ContactBlock';
import LinkButton from '../ui/LinkButton';
import { simpleSecondaryButton } from '../ui/classes';
import type { Job } from './jobs';

interface Props {
  job: Job;
  occupationName: string;
  /** False for a job of the next weeks: one link to its page instead of two reads for each job of the list. */
  read: boolean;
}

/** The database decides who sees the address and the phone, and when (booking_address, shares_contact). */
const PlaceAndContact: React.FC<Omit<Props, 'read'>> = ({ job, occupationName }) => {
  // Two reads, so that one failing does not hide the other; a failed reread keeps what is already on the screen, and the
  // phone, once read, is not read again
  const address = useAsync(() => getBookingAddress(job.id), `endereco:${job.id}`);
  const phone = useAsync(() => getCounterpartPhone({ role: 'provider', client_id: job.client_id, provider_id: null }), `celular:${job.id}`);
  const reload = (byClock?: true) => {
    address.reload(byClock);
    if (!phone.data) phone.reload(byClock);
  };
  // The client may tell or change the address until the job starts, and this person may already be on the way
  const missing = !address.data || !phone.data;
  usePolling(reload, { intervalMs: missing ? 60_000 : 300_000, slowIntervalMs: 300_000 });

  return (
    <div className="space-y-3 text-base text-gray-900 break-words">
      {address.data ? (
        <div>
          <p><strong>{t.onde}:</strong> {address.data.street}, {address.data.number}</p>
          {address.data.complement && <p>{t.enderecoComplemento(address.data.complement)}</p>}
          {address.data.reference && <p>{t.enderecoReferencia(address.data.reference)}</p>}
        </div>
      ) : address.data === null ? (
        <p>{t.semEnderecoCliente}</p>
      ) : address.error ? (
        <p>{t.enderecoFalhou} <LinkButton onClick={() => reload()}>{t.tentar}</LinkButton></p>
      ) : (
        <p className="text-gray-600">{simples.trabalho.buscando}</p>
      )}
      {phone.data ? (
        <ContactLinks phone={phone.data} occupationName={occupationName} when={formatPeriodBR(job.period)} />
      ) : (
        // Said only when the address next to it was read, and so the connection works
        address.data === undefined ? null : phone.data === null ? <p>{t.semTelefoneCliente}</p> : phone.error ? (
          <p>{t.telefoneFalhou} <LinkButton onClick={() => reload()}>{t.tentar}</LinkButton></p>
        ) : null
      )}
    </div>
  );
};

/** Where the job is and how to talk to the client, once it is accepted. Nothing for the person's own clients. */
const JobPlace: React.FC<Props> = ({ job, occupationName, read }) => {
  if (job.origin !== 'platform' || !AGREED_STATUSES.includes(job.status)) return null;
  if (!read) return <Link to={`/atendimentos/${job.id}`} className={simpleSecondaryButton}>{simples.trabalho.verEndereco}</Link>;
  return <PlaceAndContact job={job} occupationName={occupationName} />;
};

export default JobPlace;
