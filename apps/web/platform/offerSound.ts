import { Capacitor } from '@capacitor/core';
import { Haptics } from '@capacitor/haptics';

const EVERY_MS = 2400;

/** Rings and vibrates while an offer waits for its answer (plan DM-05). Returns what stops it. Never throws. */
export function ringOffer(): () => void {
  // Before any touch a browser refuses both, with a warning in the console. The app does not ask for a touch
  if (navigator.userActivation?.hasBeenActive === false && !Capacitor.isNativePlatform()) return () => undefined;
  let context: AudioContext | undefined;
  try {
    context = new AudioContext();
  } catch {
    // No sound here: the screen and the vibration tell
  }
  const ring = () => {
    void Haptics.vibrate({ duration: 500 }).catch(() => undefined);
    if (!context) return;
    void context.resume().catch(() => undefined);
    // The same two rising notes of the notice (scripts/make-offer-sound.mjs)
    for (const [after, hz] of [[0, 880], [0.2, 1174.7], [0.8, 880], [1, 1174.7]]) {
      const at = context.currentTime + after;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = hz;
      gain.gain.setValueAtTime(0.5, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.32);
    }
  };
  const safely = () => { try { ring(); } catch { /* the screen already tells */ } };
  safely();
  const timer = window.setInterval(safely, EVERY_MS);
  return () => {
    window.clearInterval(timer);
    void context?.close().catch(() => undefined);
  };
}
