import { useEffect, useState } from 'react';
import { loadPublicSettings } from '../config/features';
import type { Journey } from '../config/features';
import { applyChoiceFromQuery, deviceChoice, rememberModes, rememberedModes, showsNewScreen, WAIT_MS, watchSwitches } from './uiMode';

export interface JourneyState {
  /** True when this device should show the journey's new screen. */
  isNew: boolean;
  /** False while a journey last seen as on waits up to 300 ms for the server. */
  ready: boolean;
}

/**
 * Old or new screen for one journey. Starts from the modes last seen on the device; a journey that was on
 * waits up to 300 ms for the server before drawing, so the old screen does not flash. Re-reads on foreground
 * and every 5 minutes.
 */
export const useJourney = (journey: Journey): JourneyState => {
  const initialMode = rememberedModes()[journey];
  const [state, setState] = useState<JourneyState>(() => {
    const choice = typeof window !== 'undefined' ? applyChoiceFromQuery(window.location.search) : deviceChoice();
    return { isNew: showsNewScreen(initialMode, choice), ready: initialMode !== 'on' };
  });

  useEffect(() => {
    let alive = true;
    const read = () =>
      loadPublicSettings().then((settings) => {
        if (!alive) return;
        rememberModes(settings);
        setState({ isNew: showsNewScreen(settings.uiJourneys[journey], deviceChoice()), ready: true });
      });
    const timer = window.setTimeout(() => alive && setState((s) => (s.ready ? s : { ...s, ready: true })), WAIT_MS);
    void read();
    const stop = watchSwitches(() => void read());
    return () => {
      alive = false;
      window.clearTimeout(timer);
      stop();
    };
  }, [journey]);

  return state;
};
