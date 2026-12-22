// Whether the site is on the home screen, and whether this is an iPhone or iPad, where notices need it there.

export const isInstalled = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;

/** iPadOS introduces itself as a Mac; the touch screen tells them apart. */
export const isAppleMobile = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export const needsInstallForPush = (): boolean => isAppleMobile() && !isInstalled();
