import type { ProposalRow, RequestRow, RequestStatus } from '../../services/types';
import { isExpired } from './labels';
import type { BookingStatus, BookingView } from '../../services/bookings';

// One list for "Meus serviços" (plan SC-01): the client's requests and services together, what needs the person
// first, then what is going on, then what has ended; newest first inside each group.

export type ServiceGroup = 'voce' | 'andamento' | 'encerrado';

export interface ServiceItem {
  kind: 'pedido' | 'atendimento';
  id: string;
  occupationSlug: string;
  status: RequestStatus | BookingStatus;
  group: ServiceGroup;
  createdAt: string;
  to: string;
  /** The booking needs the person: what they do next. */
  next: 'accepted' | 'completed' | 'disputed' | null;
  /** The day a request asks for (a plain date), or the instant a booking starts. */
  day: string | Date | null;
  /** The request asks for the soonest day. */
  asap: boolean;
  /** Answers to the request; undefined when they were not counted. */
  answers?: number;
}

const BOOKING_GROUP: Record<BookingStatus, ServiceGroup> = {
  accepted: 'voce',
  completed: 'voce',
  disputed: 'voce',
  requested: 'andamento',
  paid: 'andamento',
  in_progress: 'andamento',
  released: 'encerrado',
  canceled: 'encerrado',
};

const REQUEST_GROUP: Record<RequestStatus, ServiceGroup> = {
  open: 'andamento',
  matched: 'encerrado',
  closed: 'encerrado',
  canceled: 'encerrado',
};

const ORDER: ServiceGroup[] = ['voce', 'andamento', 'encerrado'];

type WantedDay = Partial<Pick<RequestRow, 'wanted_day' | 'wanted_period'>>;

/** "O quanto antes" keeps the day it was asked on, without a period: that day was not a choice. */
export const chosenDay = (request: WantedDay): string | null => (request.wanted_period && request.wanted_day) || null;

/** `answers`: how many each request has, by its id. */
export const buildServiceList = (
  requests: ReadonlyArray<Pick<RequestRow, 'id' | 'occupation_slug' | 'status' | 'created_at'> & WantedDay>,
  bookings: ReadonlyArray<Pick<BookingView, 'id' | 'occupation_slug' | 'status' | 'created_at' | 'role'> & Partial<Pick<BookingView, 'when'>>>,
  answers?: ReadonlyMap<string, number>,
): ServiceItem[] => {
  const items: ServiceItem[] = [
    // A chosen request goes on as its service, the row below: one job, one row
    ...requests.filter(request => request.status !== 'matched').map((request): ServiceItem => {
      const received = answers?.get(request.id);
      return {
        kind: 'pedido',
        id: request.id,
        occupationSlug: request.occupation_slug,
        status: request.status,
        // An answer waits for the person to choose
        group: request.status === 'open' && received ? 'voce' : (REQUEST_GROUP[request.status] ?? 'encerrado'),
        createdAt: request.created_at,
        to: `/pedidos/${request.id}`,
        next: null,
        day: chosenDay(request),
        asap: Boolean(request.wanted_day && !request.wanted_period),
        answers: received,
      };
    }),
    // Services this person gives as a professional belong to the professional area, not here
    ...bookings
      .filter(booking => booking.role === 'client')
      .map((booking): ServiceItem => {
        const group = BOOKING_GROUP[booking.status] ?? 'encerrado';
        return {
          kind: 'atendimento',
          id: booking.id,
          occupationSlug: booking.occupation_slug,
          status: booking.status,
          group,
          createdAt: booking.created_at,
          to: `/atendimentos/${booking.id}`,
          next: group === 'voce' ? (booking.status as 'accepted' | 'completed' | 'disputed') : null,
          day: booking.when?.start ?? null,
          asap: false,
        };
      }),
  ];
  return items.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.createdAt.localeCompare(a.createdAt));
};

/** How many answers each request has. While it is open, one whose time is over does not count: it cannot be chosen. */
export const countAnswers = (
  requests: ReadonlyArray<Pick<RequestRow, 'id' | 'status'>>,
  answers: ReadonlyArray<Pick<ProposalRow, 'request_id' | 'valid_until'>>,
  now: number,
): Map<string, number> => {
  const counts = ({ id, status }: Pick<RequestRow, 'id' | 'status'>) =>
    answers.filter(answer => answer.request_id === id && (status !== 'open' || !isExpired(answer.valid_until, now))).length;
  return new Map(requests.map(request => [request.id, counts(request)]));
};
