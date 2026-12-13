// Contract of an outside ride operator (docs/ARQUITETURA.md, "Contrato de fornecedor e recuperação";
// DECISOES DD148). Server only. NOTHING HERE IS IN USE: there is no real adapter, no published
// function and no screen. A real adapter (Uber for Business guest trips, 99 Empresas) is written
// only with a test credential of that operator, because it could not be verified otherwise.
// inDrive has no public API and a price negotiated with the driver: it cannot implement this.
//
// Every answer says what is known. "unknown" is a real outcome (a timeout after the request left):
// the caller keeps the attempt and reads its status later; it never assumes a refusal.

export interface TripPoint {
  lat: number;
  lng: number;
  label: string;
}
export interface TripRequest {
  origin: TripPoint;
  destination: TripPoint;
  /** ISO instant of a scheduled pickup, or null to leave now. */
  pickupAt: string | null;
}
export interface ProviderQuote {
  /** The code of the provider that answered; a quote under another code is discarded. */
  provider: string;
  /** The operator's own reference of this price, sent back to it when the trip is requested. */
  quoteRef: string;
  /** The whole price the operator charges for the trip, in cents. */
  fareCents: number;
  currency: 'BRL';
  /** ISO instant until which the operator holds this price. */
  expiresAt: string;
  /** Minutes until a driver arrives, as the operator said, or null when it did not say. */
  etaMinutes: number | null;
  /** The operator's name of the product quoted (its category of vehicle). */
  product: string;
}
export type QuoteOutcome =
  | { status: 'quoted'; quote: ProviderQuote }
  | { status: 'unavailable'; reason: string }
  | { status: 'unknown' };
export type ScheduleOutcome =
  | { status: 'confirmed'; tripRef: string }
  | { status: 'refused'; reason: string }
  | { status: 'unknown' };
export type TripStatus =
  | { status: 'known'; state: 'searching' | 'driver_assigned' | 'in_progress' | 'completed' | 'cancelled'; etaMinutes: number | null; observedAt: string }
  | { status: 'unknown' };
export type CancelOutcome =
  | { status: 'cancelled'; feeCents: number | null }
  | { status: 'refused'; reason: string }
  | { status: 'unknown' };
export type FinalCost = { status: 'final'; fareCents: number; currency: 'BRL'; receiptRef: string } | { status: 'pending' };

/** What the account and environment of this provider were granted; a call outside it is never made. */
export interface ProviderCapabilities {
  quote: boolean;
  schedule: boolean;
  status: boolean;
  cancel: boolean;
  finalCost: boolean;
}
export interface MobilityProvider {
  readonly code: string;
  readonly capabilities: ProviderCapabilities;
  quote(trip: TripRequest, signal: AbortSignal): Promise<QuoteOutcome>;
  /** `intentKey` is this app's idempotency key: the same key never requests two trips. */
  schedule(quote: ProviderQuote, trip: TripRequest, intentKey: string, signal: AbortSignal): Promise<ScheduleOutcome>;
  status(tripRef: string, signal: AbortSignal): Promise<TripStatus>;
  cancel(tripRef: string, intentKey: string, signal: AbortSignal): Promise<CancelOutcome>;
  finalCost(tripRef: string, signal: AbortSignal): Promise<FinalCost>;
}
