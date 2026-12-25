import { PRICE_UNIT_LABELS } from '../../catalog/labels';
import type { PriceUnit } from '../../catalog/types';
import { formatCents } from '../../lib/money';
import { centsToInput } from '../../services/proFormat';
import type { ServiceRow } from '../../services/proServices';

// What the two price forms share: the old one (pages/pro/Servicos.tsx) and "Quanto você cobra?" (PriceForm.tsx).

export interface ServiceDraft {
  id?: string;
  occupation: string;
  title: string;
  description: string;
  priceMin: string;
  priceMax: string;
  unit: PriceUnit | '';
  duration: string;
  active: boolean;
  instant: boolean;
}

export const emptyDraft = (occupation: string): ServiceDraft => ({
  occupation,
  title: '',
  description: '',
  priceMin: '',
  priceMax: '',
  unit: '',
  duration: '',
  active: true,
  instant: false,
});

export const draftOf = (service: ServiceRow): ServiceDraft => ({
  id: service.id,
  occupation: service.occupation_slug,
  title: service.title,
  description: service.description ?? '',
  priceMin: centsToInput(service.price_min_cents),
  priceMax: service.price_max_cents === null ? '' : centsToInput(service.price_max_cents),
  unit: service.unit,
  duration: service.duration_minutes === null ? '' : String(service.duration_minutes),
  active: service.active,
  instant: service.instant_booking,
});

export const priceText = (service: Pick<ServiceRow, 'price_min_cents' | 'price_max_cents' | 'unit'>): string => {
  const { price_min_cents: min, price_max_cents: max } = service;
  const range = max !== null && max !== min ? `${formatCents(min)} a ${formatCents(max)}` : formatCents(min);
  return `${range} ${PRICE_UNIT_LABELS[service.unit]}`;
};
