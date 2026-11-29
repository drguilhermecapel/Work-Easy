import { db, nullable, unwrap } from './client';

// Rental without driver (O17 stage 6, PAR-608), rehearsal only. The booking is a contract with
// the rental company, separate from any ride: no driver and no leg. Money is integer cents and
// only recorded (nothing is charged). The server stays the authority on offers and states.

export type RentalVehicleClass = 'compact' | 'sedan' | 'suv' | 'van' | 'utility';
export type RentalFuelRule = 'full_to_full' | 'same_level' | 'prepaid';
export type RentalState =
  | 'requested'
  | 'confirmed'
  | 'unavailable_at_pickup'
  | 'picked_up'
  | 'returned'
  | 'damage_contested'
  | 'deposit_returned'
  | 'closed';
export type RentalAction = 'confirm' | 'unavailable' | 'pickup' | 'return' | 'return_deposit' | 'close';

export interface RentalOffer {
  id: string;
  partner_id: string;
  partner_name: string;
  coverage_ref: string;
  damage_channel: string;
  vehicle_class: RentalVehicleClass;
  pickup_area: string;
  return_area: string;
  starts_at: string;
  ends_at: string;
  min_licence_years: number;
  price_cents: number;
  deposit_cents: number;
  fuel_rule: RentalFuelRule;
  coverage: string;
  units: number;
  units_left: number;
  enabled: boolean;
  /** Null when the offer can be booked now; otherwise the reason. */
  issue: string | null;
}
export interface RentalOffers {
  simulation: boolean;
  available: boolean;
  offers: RentalOffer[];
}
export interface RentalReceipt {
  booking_id: string;
  simulation: boolean;
  final: boolean;
  /** Always false: the rehearsal records amounts and charges nothing. */
  charged: boolean;
  partner: { name: string; contract_ref: string; coverage_ref: string; damage_channel: string };
  price_cents: number;
  commission_bps: number;
  commission_cents: number;
  partner_cents: number;
  deposit_cents: number;
  deposit_held: boolean;
  damage_claim_cents: number | null;
  retained_cents: number | null;
  returned_cents: number | null;
  reconciled: boolean;
}
export interface RentalBooking {
  id: string;
  offer_id: string;
  partner_name: string;
  state: RentalState;
  vehicle_class: RentalVehicleClass;
  pickup_area: string;
  return_area: string;
  starts_at: string;
  ends_at: string;
  fuel_rule: RentalFuelRule;
  coverage: string;
  licence_years: number;
  price_cents: number;
  deposit_cents: number;
  damage_claim_cents: number | null;
  damage_note: string | null;
  contest_reason: string | null;
  resolution_note: string | null;
  can_contest: boolean;
  created_at: string;
  updated_at: string;
  receipt: RentalReceipt;
}
export interface RentalPartner {
  id: string;
  name: string;
  contract_ref: string;
  coverage_ref: string;
  damage_channel: string;
  commission_bps: number;
  valid_until: string | null;
  enabled: boolean;
}
export interface RentalRegistry {
  simulation: boolean;
  areas: string[];
  partners: RentalPartner[];
  offers: RentalOffer[];
  bookings: RentalBooking[];
}
export interface RentalPartnerInput {
  id: string;
  name: string;
  contract_ref: string;
  coverage_ref: string;
  damage_channel: string;
  commission_bps: number;
  valid_until: string;
  enabled: boolean;
}
export interface RentalOfferInput {
  id: string;
  partner: string;
  vehicle_class: RentalVehicleClass;
  pickup: string;
  return_area: string;
  starts_at: string;
  ends_at: string;
  min_licence_years: number;
  price_cents: number;
  deposit_cents: number;
  fuel_rule: RentalFuelRule;
  coverage: string;
  units: number;
  enabled: boolean;
}
export interface RentalStep {
  /** Damage claimed at return, or the part of the deposit retained. */
  cents?: number | null;
  note?: string | null;
  /** The operation conferred the renter's licence at pickup. */
  licence_checked?: boolean | null;
}

export const rideRental = {
  offers: async (pickup: string | null = null) =>
    unwrap<RentalOffers>(await db().rpc('ride_rental_offers', { p_pickup: nullable(pickup)! })),
  book: async (offer: string, licenceYears: number, key: string) =>
    unwrap<RentalBooking>(await db().rpc('ride_book_rental', { p_offer: offer, p_licence_years: licenceYears, p_key: key })),
  mine: async () => unwrap<RentalBooking[]>(await db().rpc('ride_my_rentals')),
  contestDamage: async (booking: string, reason: string, key: string) =>
    unwrap<RentalBooking>(await db().rpc('ride_contest_rental_damage', { p_booking: booking, p_reason: reason, p_key: key })),
  receipt: async (booking: string) => unwrap<RentalReceipt>(await db().rpc('ride_rental_receipt', { p_booking: booking })),
  registry: async () => unwrap<RentalRegistry>(await db().rpc('admin_ride_rentals')),
  adminBooking: async (booking: string) => unwrap<RentalBooking>(await db().rpc('admin_ride_rental_booking', { p_booking: booking })),
  savePartner: async (p: RentalPartnerInput) =>
    unwrap<RentalPartner>(
      await db().rpc('admin_save_ride_rental_partner', {
        p_id: p.id,
        p_name: p.name,
        p_contract_ref: p.contract_ref,
        p_coverage_ref: p.coverage_ref,
        p_damage_channel: p.damage_channel,
        p_commission_bps: p.commission_bps,
        p_valid_until: p.valid_until,
        p_enabled: p.enabled,
      }),
    ),
  saveOffer: async (o: RentalOfferInput) =>
    unwrap<RentalOffer>(
      await db().rpc('admin_save_ride_rental_offer', {
        p_id: o.id,
        p_partner: o.partner,
        p_vehicle_class: o.vehicle_class,
        p_pickup: o.pickup,
        p_return: o.return_area,
        p_starts_at: o.starts_at,
        p_ends_at: o.ends_at,
        p_min_licence_years: o.min_licence_years,
        p_price_cents: o.price_cents,
        p_deposit_cents: o.deposit_cents,
        p_fuel_rule: o.fuel_rule,
        p_coverage: o.coverage,
        p_units: o.units,
        p_enabled: o.enabled,
      }),
    ),
  advance: async (booking: string, action: RentalAction, key: string, step: RentalStep = {}) =>
    unwrap<RentalBooking>(
      await db().rpc('admin_advance_ride_rental', {
        p_booking: booking,
        p_action: action,
        p_key: key,
        p_cents: nullable(step.cents ?? null)!,
        p_note: nullable(step.note ?? null)!,
        p_licence_checked: nullable(step.licence_checked ?? null)!,
      }),
    ),
};
