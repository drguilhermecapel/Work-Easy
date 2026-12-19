import { holdRideDraft } from './rideDraft';

// Old links may include only an unconfirmed destination text, never coordinates.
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

/** New entries keep the passenger's destination out of URLs and browser history. */
export const rideEntryPath = (text: string): string => {
  const destination = cleanRideDestination(text);
  return destination ? holdRideDraft({
    origin: null, destination: null, text: { origin: '', destination },
    active: 'destination', instruction: '',
  }) : '/corridas';
};
