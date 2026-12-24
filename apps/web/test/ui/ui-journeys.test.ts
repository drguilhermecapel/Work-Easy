import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from '../../config/features';
import {
  applyChoiceFromQuery,
  deviceChoice,
  rememberModes,
  rememberedModes,
  setDeviceChoice,
  showsNewScreen,
} from '../../lib/uiMode';

afterEach(() => localStorage.clear());

describe('ui_journeys and surface_* settings', () => {
  it('starts with every journey off and every surface shown', () => {
    const settings = parseSettings([]);
    expect(settings.uiJourneys).toEqual({ cliente: 'off', trabalho: 'off', corrida: 'off', motorista: 'off' });
    expect(settings.surfaces).toEqual({ staffing: true, rideExtras: true, ensaio: true, prototypes: true });
    expect(settings.minClientBuild).toBe(0);
  });

  it('reads the journey map and ignores unknown journeys and modes', () => {
    const settings = parseSettings([
      { key: 'ui_journeys', value: { cliente: 'opt_in', corrida: 'on', trabalho: 'sim', extra: 'on' } },
    ]);
    expect(settings.uiJourneys).toEqual({ cliente: 'opt_in', trabalho: 'off', corrida: 'on', motorista: 'off' });
  });

  it('falls back to all off when the map has the wrong shape', () => {
    for (const value of ['on', ['on'], null, 3]) {
      expect(parseSettings([{ key: 'ui_journeys', value }]).uiJourneys).toEqual(DEFAULT_SETTINGS.uiJourneys);
    }
  });

  it('reads surfaces and the minimum build, ignoring wrong types', () => {
    const settings = parseSettings([
      { key: 'surface_staffing', value: false },
      { key: 'surface_ensaio', value: 'false' },
      { key: 'min_client_build', value: 42 },
    ]);
    expect(settings.surfaces).toEqual({ staffing: false, rideExtras: true, ensaio: true, prototypes: true });
    expect(settings.minClientBuild).toBe(42);
    expect(DEFAULT_SETTINGS.surfaces.staffing).toBe(true); // the defaults are not changed by parsing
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

  it('remembers the last modes and ignores a broken value', () => {
    expect(rememberedModes()).toEqual(DEFAULT_SETTINGS.uiJourneys);
    rememberModes(parseSettings([{ key: 'ui_journeys', value: { corrida: 'on' } }]));
    expect(rememberedModes().corrida).toBe('on');
    localStorage.setItem('we-ui-journeys', '{broken');
    expect(rememberedModes()).toEqual(DEFAULT_SETTINGS.uiJourneys);
  });
});
