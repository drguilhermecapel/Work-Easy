import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from '../../config/features';
import { REFRESH_MS, watchSwitches } from '../../lib/watchSwitches';

afterEach(() => {
  vi.useRealTimers();
});

describe('surface_* settings', () => {
  it('starts with no side product in the menu (DD237)', () => {
    const settings = parseSettings([]);
    expect(settings.surfaces).toEqual({ rides: false, staffing: false, rideExtras: false, ensaio: false, prototypes: false });
    expect(settings.minClientBuild).toBe(0);
  });

  it('reads surfaces and the minimum build, ignoring wrong types', () => {
    const settings = parseSettings([
      { key: 'surface_staffing', value: true },
      { key: 'surface_ensaio', value: 'true' },
      { key: 'min_client_build', value: 42 },
    ]);
    expect(settings.surfaces).toEqual({ rides: false, staffing: true, rideExtras: false, ensaio: false, prototypes: false });
    expect(settings.minClientBuild).toBe(42);
    expect(DEFAULT_SETTINGS.surfaces.staffing).toBe(false); // the defaults are not changed by parsing
  });

  it('ignores the switch of the old screens, which a server from before DD250 may still answer', () => {
    expect(parseSettings([{ key: 'ui_journeys', value: { cliente: 'off' } }])).toEqual(DEFAULT_SETTINGS);
  });
});

describe('watchSwitches', () => {
  it('reads again when the app comes back and from time to time, until it is stopped', () => {
    vi.useFakeTimers();
    const read = vi.fn();
    const stop = watchSwitches(read);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REFRESH_MS);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(REFRESH_MS);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
