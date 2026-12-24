import React from 'react';
import type { BookingStatus } from '../../services/bookings';
import { situacaoCliente } from '../../copy/cliente/atendimento';
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_STYLES } from '../../pages/cliente/labels';

/** `simple`: the client's words of the new journey (plan SC-10, at most 8 labels) at a readable size. */
const BookingStatusBadge: React.FC<{ status: BookingStatus; simple?: boolean }> = ({ status, simple = false }) => (
  <span className={`${simple ? 'text-sm' : 'text-xs'} font-bold px-2 py-0.5 rounded-sm ${BOOKING_STATUS_STYLES[status]}`}>
    {simple ? situacaoCliente[status] : BOOKING_STATUS_LABELS[status]}
  </span>
);

export default BookingStatusBadge;
