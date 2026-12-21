import type { RequestRow, RequestStatus } from '../../services/types';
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

export const buildServiceList = (
  requests: ReadonlyArray<Pick<RequestRow, 'id' | 'occupation_slug' | 'status' | 'created_at'>>,
  bookings: ReadonlyArray<Pick<BookingView, 'id' | 'occupation_slug' | 'status' | 'created_at' | 'role'>>,
): ServiceItem[] => {
  const items: ServiceItem[] = [
    ...requests.map(
      (request): ServiceItem => ({
        kind: 'pedido',
        id: request.id,
        occupationSlug: request.occupation_slug,
        status: request.status,
        group: REQUEST_GROUP[request.status] ?? 'encerrado',
        createdAt: request.created_at,
        to: `/pedidos/${request.id}`,
        next: null,
      }),
    ),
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
        };
      }),
  ];
  return items.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.createdAt.localeCompare(a.createdAt));
};
