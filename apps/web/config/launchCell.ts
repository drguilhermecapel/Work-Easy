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
