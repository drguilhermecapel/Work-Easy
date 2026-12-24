import { localStore } from '../platform/storage';

// "Agora não" on a card that offers something of the device: it stays away for 30 days in this browser (plan FD-10).

const PAUSE_MS = 30 * 24 * 60 * 60_000;
const key = (card: 'avisos' | 'instalar') => `we-depois-${card}`;

export const pauseCard = (card: 'avisos' | 'instalar'): boolean => localStore.set(key(card), String(Date.now()));
export const cardPaused = (card: 'avisos' | 'instalar'): boolean =>
  Date.now() - Number(localStore.get(key(card)) ?? 0) < PAUSE_MS;
