import React from 'react';
import { findOccupation } from '../../catalog';
import { formatCents } from '../../lib/money';
import type { BookingView } from '../../services/proAgenda';
import { formatPeriodBR } from '../../services/proFormat';
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_STYLES } from './labels';
import { Badge } from './ui';

/** Bookings in short lines: when, who, what and how much. */
const BookingList: React.FC<{ items: BookingView[]; empty: string; className?: string }> = ({ items, empty, className = 'text-sm' }) =>
  items.length === 0 ? (
    <p className={`${className} text-gray-500`}>{empty}</p>
  ) : (
    <ul className="space-y-2">
      {items.map(item => (
        <li key={item.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className} border-b border-gray-50 pb-2 last:border-0`}>
          <span className="font-medium text-gray-800">{formatPeriodBR(item.period)}</span>
          <span className="text-gray-600">
            {item.clientName ?? 'Cliente'} · {findOccupation(item.occupation_slug)?.name ?? item.occupation_slug} · {formatCents(item.price_cents)}
          </span>
          <Badge className={BOOKING_STATUS_STYLES[item.status]}>{BOOKING_STATUS_LABELS[item.status]}</Badge>
        </li>
      ))}
    </ul>
  );

export default BookingList;
