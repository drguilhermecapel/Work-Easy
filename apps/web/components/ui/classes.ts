// Single source of the class names shared by every area (cliente, pro, admin, cuidado, captacao).
// The area styles.ts files re-export these under their own names; change a look here, not there.

// border-field: the edge of a field is the only sign of it on a white card, so it keeps 3:1 (index.css)
const inputBase =
  'w-full border border-field rounded-xl px-3 py-2.5 text-base bg-white focus:outline-hidden focus:ring-2 focus:ring-primary/40 focus:border-primary';
export const inputClass = inputBase;
/** Input that also greys out while disabled (Pro and care forms lock fields). */
export const inputClassDisableable = `${inputBase} disabled:bg-gray-50 disabled:text-gray-500`;

export const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

const buttonBase = 'inline-flex items-center justify-center gap-2';
// On phones max-sm:min-h-11 beats a plain min-h-12 added by the caller: a taller button asks for `min-h-12!` (test/ui/button-height.test.ts)
const buttonShape = 'text-sm font-semibold rounded-xl px-4 py-2.5 max-sm:min-h-11';
const buttonDisabled = 'disabled:opacity-50 disabled:cursor-not-allowed';
export const primaryButton = `${buttonBase} bg-primary text-white ${buttonShape} hover:bg-primary-strong ${buttonDisabled}`;
export const secondaryButton = `${buttonBase} bg-white border border-gray-200 text-gray-700 ${buttonShape} hover:bg-gray-50 ${buttonDisabled}`;
export const dangerButton = `${buttonBase} bg-white border border-red-200 text-red-700 ${buttonShape} hover:bg-red-50 ${buttonDisabled}`;

/** White rounded panel with no shadow and no padding: filter bars and plain notices set their own. */
export const panelFlat = 'bg-white border border-gray-100 rounded-2xl';
/** The raised panel without padding, for the few places that need another one (`p-6` notices). */
export const cardSurface = `${panelFlat} shadow-xs`;
const cardBase = cardSurface;
/** Panel with the tighter padding on phones (Pro, care and administration screens). */
export const cardClass = `${cardBase} p-4 sm:p-5`;
/** Panel with the same padding on every width (client journey and acquisition pages). */
export const cardClassRoomy = `${cardBase} p-5`;
/** Panel with the tighter padding on every width (list items and administration records). */
export const cardClassCompact = `${cardBase} p-4`;
/** A whole row of a list that is one link: icon, text, and a shadow that grows on hover. */
export const cardRowLink = `flex items-center gap-3 ${cardClassCompact} hover:shadow-md transition-shadow`;

export const linkClass = 'text-primary underline';
/** Link inside dense administration tables: offset underline and a hover colour. */
export const linkClassOffset = 'text-primary underline underline-offset-2 hover:text-primary-strong';

// The simple interface (plan FD-06): 16 px text and a 48 px main action on every new screen. With "Letras e
// botões maiores" on (lib/uiSize.ts) the same classes read at 20 px and 60 px. The classes above do not change.
/** Main action of a simple screen: the whole width, 48 px tall, 16 px text. */
export const simpleButton = `${buttonBase} w-full min-h-12 bg-primary text-white text-base font-semibold rounded-xl px-4 py-3 hover:bg-primary-strong ${buttonDisabled}`;
/** Second action of a simple screen, same size as the main one. */
export const simpleSecondaryButton = `${buttonBase} w-full min-h-12 bg-white border border-gray-200 text-gray-700 text-base font-semibold rounded-xl px-4 py-3 hover:bg-gray-50 ${buttonDisabled}`;
/** The one question of a simple screen, above its field. */
export const simpleLabel = 'block text-base font-semibold text-gray-800 mb-2';
/** A field of a simple screen: 48 px tall, 16 px text (no zoom on iPhone). */
export const simpleInput = `${inputBase} min-h-12`;
