// Apart from classes.ts, which is in the first load: only lazy screens use this.
/**
 * Around an older block shown inside a simple screen (plan QT-10): its small text reads at 16 px, its buttons at 48 px.
 * It redefines the two size variables of the theme, because one rule per class costs more bytes in the first load.
 */
export const simpleScope = '[--text-sm:1rem] [--text-xs:1rem] [&_button]:min-h-12';
