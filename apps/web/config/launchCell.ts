/**
 * The services the launch opens (plan decision 2, DD241). Where is no question any more: the service covers the whole
 * city of São Paulo and its metropolitan region (DD246), and who asks and who works only say where they are.
 */
export const LAUNCH_CELL = {
  occupations: ['diarista', 'passadeira'],
} as const;

/**
 * The services open now, or null while every one is. The owner's list (featured_occupations) closes the others: they
 * are "em breve" and take only the waiting list.
 */
export const openServices = (featuredOccupations: readonly string[]): readonly string[] | null =>
  featuredOccupations.length > 0 ? featuredOccupations : null;
