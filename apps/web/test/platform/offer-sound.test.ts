import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ native: vi.fn(), vibrate: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: phone.native } }));
vi.mock('@capacitor/haptics', () => ({ Haptics: { vibrate: phone.vibrate } }));
import { ringOffer } from '../../platform/offerSound';

describe('som e vibração da oferta', () => {
  beforeEach(() => { vi.useFakeTimers(); phone.native.mockReturnValue(true); phone.vibrate.mockReset().mockResolvedValue(undefined); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('repete até parar, também sem som no aparelho', () => {
    const stop = ringOffer();
    vi.advanceTimersByTime(5000);
    expect(phone.vibrate).toHaveBeenCalledTimes(3);
    stop();
    vi.advanceTimersByTime(10_000);
    expect(phone.vibrate).toHaveBeenCalledTimes(3);
  });

  it('fecha o som ao parar', () => {
    const node = () => ({ connect: vi.fn(() => node()), frequency: {}, gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, start: vi.fn(), stop: vi.fn() });
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('AudioContext', class { currentTime = 0; destination = {}; resume = vi.fn().mockResolvedValue(undefined); createOscillator = node; createGain = node; close = close; });
    ringOffer()();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('no site, antes do primeiro toque, fica em silêncio', () => {
    phone.native.mockReturnValue(false);
    vi.stubGlobal('navigator', { ...navigator, userActivation: { hasBeenActive: false } });
    ringOffer()();
    expect(phone.vibrate).not.toHaveBeenCalled();
  });
});
