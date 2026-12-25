import { useState } from 'react';
import { pedidos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { toAppError } from '../../lib/errors';
import type { BookingStatus } from '../../services/bookings';
import { transitionBooking } from '../../services/proAgenda';
import type { Job } from './jobs';

const t = simples.trabalho;

/** What is said after a change whose button left the screen. Starting needs nothing: its button becomes "Terminar". */
const answer = (job: Job, to: BookingStatus, warning: string | null): string | null => {
  if (to === 'accepted') return t.aceito;
  if (to === 'completed') return job.origin === 'platform' ? t.terminadoConfirma : t.terminado;
  if (to !== 'canceled') return null;
  if (job.status === 'requested') return pedidos.recusado;
  return warning ? `${t.cancelado} ${warning}` : t.cancelado;
};

/**
 * Sends a change of a job and reads the data again. Used by the agenda and by the page of the job. `refused` is the
 * job whose last change the database did not take: the card says why, but on the agenda it may leave the list.
 */
export const useJobMoves = (reload: () => void) => {
  /** `charge`: the job of the person's own client that just ended, and leaves the list: the next step is to charge it. */
  const [notice, setNotice] = useState<{ id: string; text: string; charge?: string } | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const move = async (job: Job, to: BookingStatus, reason?: string): Promise<void> => {
    setNotice(null);
    setRefused(null);
    try {
      const text = answer(job, to, await transitionBooking(job.id, to, reason, job.status));
      if (text) setNotice({ id: `${job.id}:${to}`, text, charge: to === 'completed' && job.origin === 'own' ? job.id : undefined });
      reload();
    } catch (err) {
      // Refused: the client may have canceled or paid in the meantime. Without a connection there is nothing to read
      if (!['network', 'offline'].includes(toAppError(err).code)) {
        setRefused(job.id);
        reload();
      }
      throw err;
    }
  };
  /** A change made in a form of its own (a new time). One answer at a time: it takes the place of the last one. */
  const say = (text: string) => {
    setNotice({ id: `${text}:${Date.now()}`, text });
    setRefused(null);
    reload();
  };
  return { notice, refused, move, say };
};
