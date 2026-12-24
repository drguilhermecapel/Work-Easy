// Chrome and Edge announce once, early, that the site can be installed. The announcement is kept from the first screen
// on, so the card (components/avisos/InstallCard.tsx) can use it later. The browser's own offer is left as it is.

export interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let saved: InstallPrompt | null = null;

export const listenForInstallPrompt = (): void => {
  window.addEventListener('beforeinstallprompt', event => {
    saved = event as InstallPrompt;
  });
};

export const installPrompt = (): InstallPrompt | null => saved;
/** A prompt works once. */
export const clearInstallPrompt = (): void => {
  saved = null;
};
