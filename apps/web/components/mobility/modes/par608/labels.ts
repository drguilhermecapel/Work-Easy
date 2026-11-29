import type { RentalFuelRule, RentalState, RentalVehicleClass } from '../../../../services/rideRental';

// Plain sentences and labels of PAR-608 (rental without driver), shown before the codes are
// listed in lib/errors.ts. Rehearsal copy: nothing here promises a real vehicle or a charge.

export const RENTAL_REFUSALS: Record<string, string> = {
  ride_modality_unavailable: 'A locação não está disponível para estas áreas e este período. Nenhuma reserva foi criada.',
  offer_unavailable: 'Esta oferta não está mais disponível. Escolha outra oferta.',
  ride_rental_requirement_unmet: 'A exigência de habilitação desta oferta não foi atendida.',
  ride_rental_state_invalid: 'Esta etapa não cabe na situação atual da reserva. Atualize a lista.',
  ride_rental_deposit_invalid: 'O valor retido não pode passar da avaria registrada nem da caução.',
  ride_rental_outside_pickup_window: 'A indisponibilidade e a retirada só são registradas a partir de duas horas antes do início da locação.',
  idempotency_conflict: 'Este pedido já foi enviado com outros dados. Atualize a lista antes de tentar de novo.',
};

export const VEHICLE_CLASS: Record<RentalVehicleClass, string> = {
  compact: 'Compacto',
  sedan: 'Sedã',
  suv: 'Utilitário esportivo',
  van: 'Van',
  utility: 'Utilitário de carga',
};

export const FUEL_RULE: Record<RentalFuelRule, string> = {
  full_to_full: 'Retira e devolve com tanque cheio',
  same_level: 'Devolve com o mesmo nível da retirada',
  prepaid: 'Combustível pago na reserva',
};

export const RENTAL_STATE: Record<RentalState, string> = {
  requested: 'Pedida à locadora',
  confirmed: 'Confirmada pela locadora',
  unavailable_at_pickup: 'Veículo indisponível na retirada',
  picked_up: 'Veículo retirado',
  returned: 'Veículo devolvido',
  damage_contested: 'Avaria contestada',
  deposit_returned: 'Caução devolvida',
  closed: 'Encerrada',
};

/** "250,50" or "250" (reais) → cents; null when unreadable or negative. */
export const toCents = (text: string): number | null => {
  const clean = text.trim().replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
};
