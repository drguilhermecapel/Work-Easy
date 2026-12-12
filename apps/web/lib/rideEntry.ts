// The ride entry of the Home hands a free-text destination to /corridas in the "destino" query parameter.
// It is only ever a search text for the destination point: never coordinates, never a chosen place.

export const RIDE_DESTINATION_PARAM = 'destino';
export const RIDE_DESTINATION_MAX = 120;

/** Free text as a destination search: no control characters, single spaces, trimmed, at most 120 characters. */
export const cleanRideDestination = (text: string | null | undefined): string =>
  (text ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RIDE_DESTINATION_MAX)
    .trim();

/** Where the ride entry goes: /corridas, with the destination text when there is one. */
export const rideEntryPath = (text: string): string => {
  const destination = cleanRideDestination(text);
  return destination ? `/corridas?${RIDE_DESTINATION_PARAM}=${encodeURIComponent(destination)}` : '/corridas';
};
