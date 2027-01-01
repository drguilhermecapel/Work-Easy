import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { ganhos } from '../../copy/trabalho/ganhos';
import { simples } from '../../copy/trabalho/simples';
import { formatCents } from '../../lib/money';
import type { Period } from '../../lib/tstzrange';
import { usePolling } from '../../lib/usePolling';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { AGREED_STATUSES, type BookingEventRow, type BookingView } from '../../services/bookings';
import { isPaid, type PaymentRow } from '../../services/payments';
import type { PaymentAccountRow } from '../../services/proBilling';
import type { ReviewRow } from '../../services/reviews';
import BookingTimeline from '../cliente/BookingTimeline';
import { Stars } from '../cliente/Stars';
import ErrorAlert from '../ErrorAlert';
import { cardClassRoomy, simpleSecondaryButton } from '../ui/classes';
import { simpleScope } from '../ui/simpleScope';
import FocusedStatus from '../ui/FocusedStatus';
import JobCard from './JobCard';
import type { Job } from './jobs';
import { waitsForPayment } from './paymentGate';
import { canReceive, inAnalysis, paidDirectly } from './receivingAccount';
import { useJobMoves } from './useJobMoves';

const t = simples.trabalho;
const title = 'text-lg font-bold text-gray-900';

interface Props {
  data: {
    booking: BookingView & { when: Period };
    events: BookingEventRow[];
    payments: PaymentRow[];
    review: ReviewRow | null;
    /** The client asked to change the time of this job. */
    projectNotice: unknown;
    /** Where this person receives. Undefined when it could not be read. */
    account: PaymentAccountRow | null | undefined;
    today: string;
  };
  userId: string;
  /** A failed reread; what was read before stays on the screen. */
  error: unknown;
  reload: () => void;
}

/** /atendimentos/:id for who works, with the words and the button of the agenda; history and details stay closed. */
const WorkBooking: React.FC<Props> = ({ data, userId, error, reload }) => {
  const { booking, events, payments, review, projectNotice, account, today } = data;
  const job: Job = { ...booking, period: booking.when, clientName: booking.counterpart_name };
  // Without an account the client cannot pay in the app; not knowing counts as having one
  const receives = account === undefined || canReceive(account);
  const direct = paidDirectly(account);
  const { notice, move } = useJobMoves(reload);
  const rides = useRideNetwork();
  // The payment arrives while the person looks at the job (plan QT-09), and so can the approval of the account that
  // receives it; the rest changes seldom
  const waiting = waitsForPayment(job, receives || inAnalysis(account));
  usePolling(reload, { intervalMs: waiting ? 20_000 : 300_000, slowIntervalMs: waiting ? 60_000 : 300_000 });
  const paid = payments.find(item => isPaid(item) || item.status === 'held');

  return (
    <div className={`mx-auto max-w-xl px-4 py-8 space-y-5 ${simpleScope}`}>
      <Link to="/pro/agenda" className="inline-flex min-h-11 items-center gap-1 text-base font-semibold text-primary">
        <ChevronLeft size={20} aria-hidden="true" /> {t.voltarAgenda}
      </Link>
      <h1 className="text-2xl font-bold text-gray-800">{t.titulo}</h1>
      {notice && <FocusedStatus key={notice.id}>{notice.text}</FocusedStatus>}
      <ErrorAlert error={error} withAction onRetry={reload} />
      {Boolean(projectNotice) && (
        <section aria-labelledby="atendimento-mudanca" className="space-y-1 rounded-2xl border border-amber-100 bg-amber-50 p-5 text-base text-amber-900">
          <h2 id="atendimento-mudanca" className="font-bold">{t.mudancaTitulo}</h2>
          <p>{t.mudancaTexto}</p>
        </section>
      )}
      <JobCard
        job={job}
        today={today}
        receives={receives}
        sent={inAnalysis(account)}
        direct={direct}
        main
        page
        onMove={(to, reason) => move(job, to, reason)}
        // The page behind this link can only say no while the rides are closed
        tools={rides.open && job.origin === 'platform' && AGREED_STATUSES.includes(job.status) && (
          <Link to={`/atendimentos/${job.id}/mobilidade`} className={simpleSecondaryButton}>{t.transporte}</Link>
        )}
      >
        {job.origin === 'platform' && (
          <section aria-labelledby="atendimento-pagamento" className={`${cardClassRoomy} space-y-1`}>
            <h2 id="atendimento-pagamento" className={title}>{t.pagamento}</h2>
            <p className="text-base text-gray-700">{paid ? t.pagou(formatCents(paid.amount_cents)) : direct ? ganhos.conta.direto : t.semPagamento}</p>
          </section>
        )}
        <BookingTimeline events={events} booking={booking} userId={userId} labels={t.situacao} />
      </JobCard>
      {review && (
        <section aria-labelledby="atendimento-nota" className={`${cardClassRoomy} space-y-2`}>
          <h2 id="atendimento-nota" className={title}>{t.nota}</h2>
          <Stars value={review.rating} />
          {review.comment && <p className="text-base text-gray-700 whitespace-pre-line break-words">{review.comment}</p>}
        </section>
      )}
    </div>
  );
};

export default WorkBooking;
