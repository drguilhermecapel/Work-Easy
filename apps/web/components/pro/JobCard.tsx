import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { atendimento } from '../../copy/cliente/atendimento';
import { pedidos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { AGREED_STATUSES, type BookingStatus } from '../../services/bookings';
import { bookingNumber } from '../cliente/clientBookingModel';
import HumanHelpLink from '../cliente/HumanHelpLink';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { cardClassRoomy, simpleButton, simpleSecondaryButton } from '../ui/classes';
import ConfirmDialog from '../ui/ConfirmDialog';
import AcceptBooking from './AcceptBooking';
import CancelJob from './CancelJob';
import JobSummary from './JobSummary';
import { isDue, jobWhen, type Job } from './jobs';
import MoreOptions from './MoreOptions';
import { waitsForPayment } from './paymentGate';
import ReceivingNotice from './ReceivingNotice';

const t = simples.trabalho;

/** What a job with nothing left to do says. The person's own clients confirm nothing in the app. */
const outcome = (job: Job): string | null => {
  if (job.status === 'completed') return job.origin === 'platform' ? t.esperaConfirmar : null;
  if (job.status === 'released') return t.encerrado;
  if (job.status === 'canceled') return atendimento.cancelado;
  return job.status === 'disputed' ? atendimento.comProblema : null;
};

interface Props {
  job: Job;
  /** São Paulo day read together with the job. */
  today: string;
  /** Whether the client can already pay in the app. */
  receives: boolean;
  /** The data to receive went in and waits for the approval. */
  sent?: boolean;
  /** The client pays this person directly (DD258): there is nothing to ask for, and nothing to wait for. */
  direct?: boolean;
  /** Its button is the main one of the screen. */
  main: boolean;
  /** The page of the job, and not one card of the agenda. */
  page?: boolean;
  /** Sends the change; a refusal of the database is shown here, next to the button. */
  onMove: (to: BookingStatus, reason?: string) => Promise<void>;
  /** What the screen offers for this job, under the closed options. */
  tools?: React.ReactNode;
  /** The details of the page, under the closed options too. */
  children?: React.ReactNode;
}

/** One job of who works: when, who, where, how to talk to the client, and one action (plan QT-10). */
const JobCard: React.FC<Props> = ({ job: read, today, receives, sent = false, direct = false, main, page = false, onMove, tools, children }) => {
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState<'refuse' | 'start' | 'finish' | null>(null);
  const [failed, setFailed] = useState<{ status: BookingStatus; error: unknown } | null>(null);
  const [moved, setMoved] = useState<{ from: BookingStatus; to: BookingStatus } | null>(null);
  // Two quick taps come before the button is drawn as disabled
  const locked = useRef(false);
  // The answer of the database is shown at once; what is read after it has the last word
  const job: Job = moved?.from === read.status ? { ...read, status: moved.to } : read;
  const { status } = job;

  const move = async (to: BookingStatus, reason?: string) => {
    if (locked.current) return;
    locked.current = true;
    setSending(true);
    setFailed(null);
    try {
      await onMove(to, reason);
      setMoved({ from: read.status, to });
    } catch (error) {
      setFailed({ status, error });
    } finally {
      locked.current = false;
      setSending(false);
      setAsking(null);
    }
  };

  const waiting = waitsForPayment(job, receives);
  // There is no way to pay this person in the app yet, and once the job starts the client no longer can (payments-create)
  const unpayable = !receives && !direct && waitsForPayment(job);
  // On the agenda one notice above the list speaks for every job; on the page it comes after the address and the phone
  const needsAccount = page && unpayable;
  const due = isDue(job.period, today);
  const canStart = status === 'paid' || (status === 'accepted' && !waiting);
  // The approval of the account can arrive with the question open: "Começar" leaves the card, and the question with it
  if (asking === 'start' && !canStart) setAsking(null);
  const cancelable = status === 'accepted';
  const chargeable = job.origin === 'own' && (status === 'accepted' || status === 'in_progress' || status === 'completed');
  // Neither starting nor finishing can be undone
  const questions = {
    refuse: { title: pedidos.recusarTitulo, text: pedidos.recusarTexto, yes: pedidos.recusarSim, no: t.voltar, to: 'canceled' },
    start: {
      title: t.comecarTitulo,
      text: [!due && t.comecarDia(jobWhen(job.period, today)), unpayable ? t.comecarSemPagar : t.comecarVolta].filter(Boolean).join(' '),
      yes: t.comecarSim,
      no: t.voltar,
      to: 'in_progress',
    },
    finish: { title: t.terminarTitulo, text: t.terminarTexto, yes: t.terminarSim, no: t.ainda, to: 'completed' },
  } as const;
  const question = asking && questions[asking];
  const ended = outcome(job);
  const help = <HumanHelpLink occupationName={findOccupation(job.occupation_slug)?.name ?? job.occupation_slug} number={bookingNumber(job.id)} />;
  // The database lets who works cancel only what was not paid: from there on the way out is a person of the team
  const helped = status !== 'disputed' && (page || (job.origin === 'platform' && AGREED_STATUSES.includes(status)));

  const options = (cancelable || chargeable || helped || Boolean(tools)) && (
    <MoreOptions label={page ? simples.maisOpcoes : simples.agenda.outrasOpcoes}>
      {chargeable && <Link to={`/pro/cobrancas?atendimento=${job.id}`} className={simpleSecondaryButton}>{t.cobrar}</Link>}
      {tools}
      {cancelable && <CancelJob sending={sending} onCancel={reason => void move('canceled', reason)} />}
      {children}
      {helped && (
        <div className="space-y-2">
          <p className="text-base text-gray-700">{status === 'paid' ? t.naoPodeIr : t.ajuda}</p>
          {help}
        </div>
      )}
    </MoreOptions>
  );

  return (
    <>
      <div className={`${cardClassRoomy} space-y-4`}>
        <JobSummary job={job} today={today} title={page ? 'h2' : 'h3'} alwaysRead={page} />
        {job.notes && <p className="text-base text-gray-700 whitespace-pre-line break-words">{t.observacoes(job.notes)}</p>}
        {ended && <p className="text-base text-gray-700">{ended}</p>}
        {status === 'canceled' && job.canceled_reason && <p className="text-base text-gray-700 whitespace-pre-line break-words">{t.motivo(job.canceled_reason)}</p>}
        {status === 'disputed' && help}
        {status === 'requested' && (
          <>
            <AcceptBooking booking={job} className={main ? simpleButton : simpleSecondaryButton} disabled={sending} onAccept={() => void move('accepted')} simple>
              {sending && !asking ? t.enviando : t.aceitar}
            </AcceptBooking>
            <Button variant="simpleSecondary" disabled={sending} onClick={() => setAsking('refuse')}>{pedidos.naoPosso}</Button>
          </>
        )}
        {waiting && <p className="text-base text-gray-700">{pedidos.esperaPagamento}</p>}
        {needsAccount && <ReceivingNotice main={main} sent={sent} />}
        {/* One button for both, and never `disabled`, which drops the focus: it stays here when the job starts */}
        {(canStart || status === 'in_progress') && (
          <Button
            variant={main && !needsAccount ? 'simple' : 'simpleSecondary'}
            aria-disabled={sending}
            onClick={() => (!canStart ? setAsking('finish') : due && !unpayable ? void move('in_progress') : setAsking('start'))}
          >
            {sending && !asking ? t.enviando : canStart ? pedidos.comecar : t.terminar}
          </Button>
        )}
        {/* A job that changed in the meantime speaks for itself: the refusal is about what it was */}
        <ErrorAlert error={failed?.status === status ? failed.error : null} />
        {!page && options}
      </div>
      {page && options}
      {question && (
        <ConfirmDialog
          open
          title={question.title}
          confirmLabel={question.yes}
          cancelLabel={question.no}
          danger={asking === 'refuse'}
          busy={sending}
          onConfirm={() => void move(question.to)}
          onCancel={() => setAsking(null)}
        >
          {question.text}
        </ConfirmDialog>
      )}
    </>
  );
};

export default JobCard;
