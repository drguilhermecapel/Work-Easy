import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navApps, navLinks, openNav, rememberedNav } from '../../platform/driverNav';

const point = { lat: -23.61, lng: -46.63 };
const agent = (value: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value);

describe('navegar em outro aplicativo', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('monta os três endereços só com o ponto', () => {
    expect(navLinks(point)).toEqual({
      waze: 'https://waze.com/ul?ll=-23.61%2C-46.63&navigate=yes',
      google: 'https://www.google.com/maps/dir/?api=1&destination=-23.61%2C-46.63&travelmode=driving',
      apple: 'https://maps.apple.com/?daddr=-23.61,-46.63&dirflg=d',
    });
  });

  it('abre e lembra a escolha', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(rememberedNav()).toBeNull();
    expect(openNav('waze', point)).toBe(true);
    expect(open).toHaveBeenCalledExactlyOnceWith(navLinks(point).waze, '_blank', 'noopener,noreferrer');
    expect(rememberedNav()).toBe('waze');
  });

  it('só oferece o Apple Mapas em aparelho da Apple, mesmo com a escolha guardada', () => {
    localStorage.setItem('workeasy:nav-app', 'apple');
    agent('Mozilla/5.0 (Linux; Android 14)');
    expect(navApps()).toEqual(['waze', 'google']);
    expect(rememberedNav()).toBeNull();
    agent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    expect(rememberedNav()).toBe('apple');
    localStorage.setItem('workeasy:nav-app', 'outro');
    expect(rememberedNav()).toBeNull();
  });
});
