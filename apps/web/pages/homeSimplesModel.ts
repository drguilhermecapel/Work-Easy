import type { LexicalSearchState } from '../catalog/useLexicalEngine';
import { LAUNCH_CELL } from '../config/launchCell';
import type { ServiceItem } from './cliente/meusServicosList';

// Choices of the simple Home (plan SC-03), apart from the screen so they can be tested on their own.

export const MAX_SHORTCUTS = 6;

/** The launch services by name: the Home draws them before the catalogue arrives (a test compares the two). */
const LAUNCH_NAMES: Partial<Record<string, string>> = {
  diarista: 'Diarista',
  passadeira: 'Passadeira',
} satisfies Record<(typeof LAUNCH_CELL.occupations)[number], string>;

/** The name of a service, or undefined while the catalogue that knows it is on its way. */
export const serviceName = (slug: string, { engine }: Pick<LexicalSearchState, 'engine'>): string | undefined =>
  LAUNCH_NAMES[slug] ?? engine?.find(slug)?.name;

export interface Shortcut {
  slug: string;
  /** Undefined while the catalogue is on its way: the screen keeps its place. */
  name: string | undefined;
}

/** The shortcuts: the owner's list (featured_occupations) or the launch cell's, without slugs the catalogue lacks. */
export const shortcutsOf = (featured: readonly string[], lexical: Pick<LexicalSearchState, 'engine' | 'waiting'>): Shortcut[] =>
  (featured.length > 0 ? featured : LAUNCH_CELL.occupations)
    .map(slug => ({ slug, name: serviceName(slug, lexical) }))
    .filter(({ name }) => name !== undefined || lexical.waiting)
    .slice(0, MAX_SHORTCUTS);

/** The one item the "Em andamento" card shows: what needs the person first, then what is going on. */
export const ongoingItem = (items: ServiceItem[]): ServiceItem | undefined => items.find(item => item.group !== 'encerrado');
