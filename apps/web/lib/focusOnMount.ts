/**
 * As the `ref` of a title or a notice (with tabIndex -1) that takes the place of the control the person tapped: without
 * it the focus goes back to the top of the page, and a screen reader says nothing about what changed.
 */
export const focusOnMount = (element: HTMLElement | null): void => element?.focus();
