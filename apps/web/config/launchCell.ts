/**
 * The launch cell of plan decision 2 (LO-02): where and what the first services open. The request form offers
 * the districts only once the owner saves them in platform_settings.pilot_neighborhoods; this file is the
 * reference the admin screen offers in one tap, and the order the next districts open in, gate by gate.
 */
export const LAUNCH_CELL = {
  districts: ['vila-mariana', 'saude', 'moema'],
  occupations: ['diarista', 'passadeira'],
  nextDistricts: ['campo-belo', 'cursino', 'ipiranga', 'jabaquara'],
} as const;

/**
 * The services open now, or null while the launch cell is off. It turns on with the owner's list of districts
 * (pilot_neighborhoods): from then on, every other service is "em breve" and takes only the waiting list.
 * The owner's shortcuts (featured_occupations) are the list of open services when there are any.
 */
export const openServices = (pilotNeighborhoods: readonly string[], featuredOccupations: readonly string[]): readonly string[] | null => {
  if (pilotNeighborhoods.length === 0) return null;
  return featuredOccupations.length > 0 ? featuredOccupations : LAUNCH_CELL.occupations;
};
