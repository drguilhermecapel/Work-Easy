import { afterEach, expect, it, vi } from 'vitest';
import { loadMap } from '../../components/mobility/rideMapLibrary';

const setWorkerUrl = vi.hoisted(() => vi.fn());
vi.mock('maplibre-gl', () => ({ setWorkerUrl, addProtocol: vi.fn() }));
vi.mock('pmtiles', () => ({ Protocol: class { tile = vi.fn(); } }));
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({
  default: '/assets/maplibre-gl-worker-hash.js',
}));

afterEach(() => vi.restoreAllMocks());

it('usa uma URL diferente da versão em cache que bloqueava o OpenFreeMap no worker', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => null,
  } as unknown as WebGL2RenderingContext);
  await loadMap();
  expect(setWorkerUrl).toHaveBeenCalledExactlyOnceWith('/assets/maplibre-gl-worker-hash.js?v=mapas-1');
});
