import React from 'react';
import { findOccupation } from '../../catalog';
import { pedidos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { formatCents } from '../../lib/money';
import JobPlace from './JobPlace';
import { isNear, jobWhen, type Job } from './jobs';
import { BOOKING_STATUS_STYLES } from './labels';

const t = simples.trabalho;

interface Props {
  job: Job;
  today: string;
  title?: 'h2' | 'h3';
  /** On the page of the job the address and the phone are read whatever the day is. */
  alwaysRead?: boolean;
}

/** When, who, how much, where and how to talk to the client: the same on the home, on the agenda and on the page of the job. */
const JobSummary: React.FC<Props> = ({ job, today, title: Title = 'h3', alwaysRead = false }) => {
  const occupationName = findOccupation(job.occupation_slug)?.name ?? job.occupation_slug;
  // Before the accept, the value comes with its commission next to the button (AcceptBooking)
  const priced = job.price_cents > 0 && job.status !== 'requested';
  const fee = job.platform_fee_cents ?? 0;
  const read = alwaysRead || isNear(job.period, today);
  return (
    <div className="space-y-3">
      <div>
        <Title className="text-lg font-bold text-gray-900">{jobWhen(job.period, today)}</Title>
        <p className="text-base text-gray-700 break-words">
          {job.clientName ?? t.cliente} · {occupationName}
          {priced && ` · ${formatCents(job.price_cents)}`}
        </p>
        {priced && fee > 0 && <p className="text-base text-gray-700">{pedidos.recebe(formatCents(job.price_cents - fee))}</p>}
        {/* Once accepted and near, the address itself is right below */}
        {job.neighborhoods && (job.status === 'requested' || !read) && <p className="text-base text-gray-700">{pedidos.bairro(job.neighborhoods.name)}</p>}
        <p aria-live="polite" className="mt-2">
          <span className={`rounded-full px-3 py-1 text-base font-semibold ${BOOKING_STATUS_STYLES[job.status]}`}>{t.situacao[job.status]}</span>
        </p>
      </div>
      <JobPlace job={job} occupationName={occupationName} read={read} />
    </div>
  );
};

export default JobSummary;
