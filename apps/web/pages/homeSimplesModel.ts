import { findOccupation } from '../catalog';
import { LAUNCH_CELL } from '../config/launchCell';
import type { ServiceItem } from './cliente/meusServicosList';

// Choices of the simple Home (plan SC-03), apart from the screen so they can be tested on their own.

export const MAX_SHORTCUTS = 6;

/** The shortcuts: the owner's list (featured_occupations) or the launch cell's, without slugs the catalogue lacks. */
export const shortcutSlugs = (featured: readonly string[]): string[] =>
  (featured.length > 0 ? featured : LAUNCH_CELL.occupations).filter(slug => findOccupation(slug)).slice(0, MAX_SHORTCUTS);

/** The one item the "Em andamento" card shows: what needs the person first, then what is going on. */
export const ongoingItem = (items: ServiceItem[]): ServiceItem | undefined => items.find(item => item.group !== 'encerrado');
