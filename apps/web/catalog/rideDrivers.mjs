/** Who drives for the rides: called on the ride screens, never by a request, and registers only while rides are taken. */
export const RIDE_DRIVERS = new Set(['motorista-de-aplicativo', 'taxista', 'mototaxista']);

/** What the lists of services show: who drives is not asked for by a request, so is not in them (DD238). */
export const askedByRequest = ({ slug }) => !RIDE_DRIVERS.has(slug);
