/** Vibrates and plays one short sound when a request arrives with the screen open (plan QT-09). Never throws. */
export const newOrderCue = (): void => {
  try {
    // Before any touch the browser refuses both, with a warning in the console
    if (typeof navigator === 'undefined' || navigator.userActivation?.hasBeenActive === false) return;
    navigator.vibrate?.([200, 100, 200]);
    if (typeof AudioContext === 'undefined') return;
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 660;
    gain.gain.value = 0.08;
    oscillator.connect(gain).connect(context.destination);
    oscillator.onended = () => void context.close().catch(() => undefined);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.3);
  } catch {
    // No sound on this device: the card on the screen already tells
  }
};
