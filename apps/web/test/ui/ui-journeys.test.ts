import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from '../../config/features';
import {
  applyChoiceFromQuery,
  deviceChoice,
  rememberModes,
  rememberedModes,
  setDeviceChoice,
  showsNewScreen,
} from '../../lib/uiMode';

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('ui_journeys and surface_* settings', () => {
  it('starts with the simple screens on and no side product in the menu (DD237)', () => {
    const settings = parseSettings([]);
    expect(settings.uiJourneys).toEqual({ cliente: 'on', trabalho: 'on', corrida: 'on', motorista: 'on' });
    expect(settings.surfaces).toEqual({ rides: false, staffing: false, rideExtras: false, ensaio: false, prototypes: false });
    expect(settings.minClientBuild).toBe(0);
  });

  it('reads the journey map and ignores unknown journeys and modes', () => {
    const settings = parseSettings([
      { key: 'ui_journeys', value: { cliente: 'opt_in', corrida: 'off', trabalho: 'sim', extra: 'on' } },
    ]);
    expect(settings.uiJourneys).toEqual({ cliente: 'opt_in', trabalho: 'on', corrida: 'off', motorista: 'on' });
  });

  it('falls back to the defaults when the map has the wrong shape', () => {
    for (const value of ['on', ['on'], null, 3]) {
      expect(parseSettings([{ key: 'ui_journeys', value }]).uiJourneys).toEqual(DEFAULT_SETTINGS.uiJourneys);
    }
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
});

describe('device choice', () => {
  it('applies the rule of each mode', () => {
    expect(showsNewScreen('off', 'nova')).toBe(false);
    expect(showsNewScreen('opt_in', null)).toBe(false);
    expect(showsNewScreen('opt_in', 'nova')).toBe(true);
    expect(showsNewScreen('on', null)).toBe(true);
    expect(showsNewScreen('on', 'antiga')).toBe(false);
  });

  it('keeps ?ui=nova and ?ui=antiga and clears with ?ui=padrao', () => {
    expect(applyChoiceFromQuery('?ui=nova')).toBe('nova');
    expect(applyChoiceFromQuery('')).toBe('nova');
    expect(applyChoiceFromQuery('?ui=antiga')).toBe('antiga');
    expect(applyChoiceFromQuery('?ui=qualquer')).toBe('antiga');
    expect(applyChoiceFromQuery('?ui=padrao')).toBeNull();
    setDeviceChoice('nova');
    expect(deviceChoice()).toBe('nova');
  });

  it('keeps the old screens only while the tab is open, so no phone stays behind on them', () => {
    setDeviceChoice('nova');
    setDeviceChoice('antiga');
    expect(deviceChoice()).toBe('antiga');
    expect(localStorage.getItem('we-ui-2')).toBeNull();
    sessionStorage.clear(); // another tab, or the next visit
    expect(deviceChoice()).toBeNull();
  });

  it('goes on when the browser refuses to keep anything', () => {
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => setDeviceChoice('antiga')).not.toThrow();
    expect(() => rememberModes(DEFAULT_SETTINGS)).not.toThrow();
    refused.mockRestore();
    expect(rememberedModes()).toEqual(DEFAULT_SETTINGS.uiJourneys);
  });

  it('remembers the last modes and ignores a broken value', () => {
    expect(rememberedModes()).toEqual(DEFAULT_SETTINGS.uiJourneys);
    rememberModes(parseSettings([{ key: 'ui_journeys', value: { corrida: 'off' } }]));
    expect(rememberedModes().corrida).toBe('off');
    localStorage.setItem('we-ui-journeys-2', '{broken');
    expect(rememberedModes()).toEqual(DEFAULT_SETTINGS.uiJourneys);
  });
});
