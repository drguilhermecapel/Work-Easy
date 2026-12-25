import type { MouseEvent } from 'react';

/** On the <summary> of a row that opens in place: what it opens comes into view, not under the bar at the bottom. */
export const showOpened = (event: MouseEvent<HTMLElement>): void => {
  const row = event.currentTarget.parentElement as HTMLDetailsElement;
  // The click comes before the row opens
  if (!row.open) requestAnimationFrame(() => row.scrollIntoView?.({ block: 'nearest' }));
};
