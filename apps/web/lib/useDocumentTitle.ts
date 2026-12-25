import { useEffect } from 'react';

// Not the one of catalog/prose.mjs: the pages that use this must not bring the texts of the catalog with them
const SITE_NAME = 'WorkEasy';

/** The name of the page comes first: it is what the phone shows in the list of open pages. */
export const pageTitle = (name: string): string => `${name} | ${SITE_NAME}`;

/**
 * Sets the tab title while a page is shown and puts the site name back when it
 * goes away. On a first load the prerendered HTML already carries the same
 * title (the text comes from catalog/prose.mjs); this keeps it right when the
 * visitor moves between pages without a reload. `null` leaves the title alone.
 */
export const useDocumentTitle = (title: string | null): void => {
  useEffect(() => {
    if (!title) return;
    document.title = title;
    return () => {
      document.title = SITE_NAME;
    };
  }, [title]);
};
