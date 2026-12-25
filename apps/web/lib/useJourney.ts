import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../config/features';
import type { Journey } from '../config/features';
import { applyChoiceFromQuery, deviceChoice, rememberModes, rememberedModes, showsNewScreen, watchSwitches } from './uiMode';

/**
 * Simple or old screen for one journey. Draws at once from the modes last seen on the device (all on, on a first
 * visit) and follows the server when it answers, on foreground and every 5 minutes.
 */
export const useJourney = (journey: Journey): { /** True when this device shows the journey's simple screen. */ isNew: boolean } => {
  const [isNew, setIsNew] = useState(() => {
    const choice = typeof window !== 'undefined' ? applyChoiceFromQuery(window.location.search) : deviceChoice();
    return showsNewScreen(rememberedModes()[journey], choice);
  });

  useEffect(() => {
    let alive = true;
    const read = () =>
      loadPublicSettings().then((settings) => {
        // A failed read answers with the defaults themselves: it never changes the screen in front of the person
        if (!alive || settings === DEFAULT_SETTINGS) return;
        rememberModes(settings);
        setIsNew(showsNewScreen(settings.uiJourneys[journey], deviceChoice()));
      });
    void read();
    const stop = watchSwitches(() => void read());
    return () => {
      alive = false;
      stop();
    };
  }, [journey]);

  return { isNew };
};
