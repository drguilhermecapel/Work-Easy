import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RideCityMap from '../../components/mobility/RideCityMap';
import RideMapOnDemand from '../../components/mobility/RideMapOnDemand';
import {
  cityMapRequest, cityMapStyle, firstMapSource, METRO_BOUNDS, OWN_MAP_ORIGIN, ownMapArchive,
} from '../../components/mobility/rideCityStyle';

const loadMap = vi.hoisted(() => vi.fn());
vi.mock('../../components/mobility/rideMapLibrary', () => ({ loadMap }));

const ARCHIVE = OWN_MAP_ORIGIN + '/metro-20261221.pmtiles';
const PUBLIC = 'https://tiles.openfreemap.org/planet';
const SAUDE = { lat: -23.618, lng: -46.638 };

interface Opened { source: string; center: number[]; zoom: number; painter: object | undefined; emit: (name: string) => void; moveTo: (next: number[]) => void; load: () => void }
const opened: Opened[] = [];
/** Every map that the screen opens, each with its own events. `load` fires only when the test says so. */
function fakeLibrary(painter: object | undefined = {}) {
  const noOp = () => {};
  loadMap.mockResolvedValue({
    Map: class {
      painter = painter;
      keyboard = { disableRotation: noOp };
      touchZoomRotate = { disableRotation: noOp };
      cooperativeGestures = { enable: noOp, disable: noOp };
      listeners = new Map<string, () => void>();
      center: number[];
      zoom: number;
      constructor(options: { style: ReturnType<typeof cityMapStyle>; center: number[]; zoom: number }) {
        this.center = options.center;
        this.zoom = options.zoom;
        const listeners = this.listeners;
        opened.push({
          source: (options.style.sources.city as { url: string }).url, center: options.center, zoom: options.zoom, painter,
          emit: name => listeners.get(name)?.(), moveTo: next => { this.center = next; }, load: () => listeners.get('load')?.(),
        });
      }
      addControl = noOp;
      getZoom = () => this.zoom;
      getCenter = () => ({ lng: this.center[0], lat: this.center[1] });
      getSource = () => ({ setData: noOp });
      getContainer = () => ({ clientHeight: 300, clientWidth: 420 });
      fitBounds = noOp;
      jumpTo = noOp;
      remove = noOp;
      on = (name: string, cb: () => void) => this.listeners.set(name, cb);
      once = (name: string, cb: () => void) => this.listeners.set(name, cb);
      off = noOp;
    },
    LngLatBounds: class { extend = noOp; isEmpty = () => false; },
    Marker: class { setLngLat() { return this; } addTo() { return this; } remove = noOp; },
    NavigationControl: class {},
  });
}
const sources = () => opened.map(map => map.source);

beforeEach(() => { opened.length = 0; loadMap.mockReset(); fakeLibrary(); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('fonte do mapa', () => {
  it('sem a variável usa o OpenFreeMap; com ela, o arquivo próprio e as fontes ao lado dele', () => {
    vi.stubEnv('VITE_RIDE_PMTILES_PATH', '');
    expect(firstMapSource([SAUDE])).toBe('public');
    expect(cityMapStyle('own').sources.city).toEqual({ type: 'vector', url: PUBLIC });
    vi.stubEnv('VITE_RIDE_PMTILES_PATH', ARCHIVE);
    expect(firstMapSource([SAUDE])).toBe('own');
    expect(firstMapSource([])).toBe('own');
    const style = cityMapStyle('own');
    expect(style.sources.city).toEqual({ type: 'vector', url: 'pmtiles://' + ARCHIVE });
    expect(style.glyphs).toBe(OWN_MAP_ORIGIN + '/fonts/{fontstack}/{range}.pbf');
    expect(JSON.stringify(style)).not.toContain('openfreemap');
    expect(cityMapStyle('public').sources.city).toEqual({ type: 'vector', url: PUBLIC });
  });

  it('um ponto fora da região metropolitana começa pelo mapa público', () => {
    vi.stubEnv('VITE_RIDE_PMTILES_PATH', ARCHIVE);
    expect(firstMapSource([SAUDE, { lat: -22.9, lng: -43.2 }])).toBe('public');
  });

  it.each([
    'https://outro.example/metro.pmtiles', OWN_MAP_ORIGIN + '/metro.pmtiles?chave=1', OWN_MAP_ORIGIN + '/metro.zip',
    OWN_MAP_ORIGIN.replace('https:', 'http:') + '/metro.pmtiles', OWN_MAP_ORIGIN.replace('//', '//a@') + '/metro.pmtiles', 'https://',
  ])('recusa %s e fica com o mapa público', value => {
    vi.stubEnv('VITE_RIDE_PMTILES_PATH', value);
    expect(ownMapArchive()).toBeNull();
    expect(firstMapSource([])).toBe('public');
  });

  it('só deixa sair pedido para o arquivo próprio, suas fontes e o OpenFreeMap', () => {
    vi.stubEnv('VITE_RIDE_PMTILES_PATH', ARCHIVE);
    for (const url of ['pmtiles://' + ARCHIVE, 'pmtiles://' + ARCHIVE + '/14/6051/7569', OWN_MAP_ORIGIN + '/fonts/Noto%20Sans%20Regular/0-255.pbf', PUBLIC]) {
      expect(cityMapRequest(url)).toEqual({ url, credentials: 'same-origin', referrerPolicy: 'no-referrer' });
    }
    for (const url of ['pmtiles://https://outro.example/a.pmtiles', 'pmtiles://' + ARCHIVE + 'x', OWN_MAP_ORIGIN + '/outra.pbf']) {
      expect(() => cityMapRequest(url)).toThrow();
    }
  });
});

describe('troca pela reserva', () => {
  beforeEach(() => vi.stubEnv('VITE_RIDE_PMTILES_PATH', ARCHIVE));

  it('o arquivo próprio que falha dá lugar ao público uma só vez, no mesmo lugar do mapa', async () => {
    render(createElement(RideCityMap, { points: [SAUDE] }));
    await waitFor(() => expect(sources()).toEqual(['pmtiles://' + ARCHIVE]));
    expect(screen.queryByText('OpenFreeMap')).toBeNull();
    act(() => { opened[0].emit('error'); opened[0].emit('error'); });
    await waitFor(() => expect(sources()).toEqual(['pmtiles://' + ARCHIVE, PUBLIC]));
    expect(opened[1]).toMatchObject({ center: opened[0].center, zoom: opened[0].zoom });
    expect(screen.getByText('OpenFreeMap')).toBeVisible();
    expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeVisible();
    act(() => opened[1].emit('error'));
    expect(screen.getByText(/Mapa indisponível/)).toBeVisible();
    expect(opened).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(sources()).toEqual(['pmtiles://' + ARCHIVE, PUBLIC, 'pmtiles://' + ARCHIVE]));
  });

  it('o arquivo próprio que não responde em 8 segundos dá lugar ao público', async () => {
    vi.useFakeTimers();
    render(createElement(RideCityMap, { points: [] }));
    await act(() => vi.advanceTimersByTimeAsync(7_900));
    expect(sources()).toEqual(['pmtiles://' + ARCHIVE]);
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(sources()).toEqual(['pmtiles://' + ARCHIVE, PUBLIC]);
    act(() => opened[1].load());
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(opened).toHaveLength(2);
  });

  it('sair da região coberta continua no mapa público, no lugar para onde a pessoa foi', async () => {
    render(createElement(RideCityMap, { points: [] }));
    await waitFor(() => expect(opened).toHaveLength(1));
    act(() => opened[0].load());
    act(() => { opened[0].moveTo([-46.7, -23.6]); opened[0].emit('moveend'); });
    expect(opened).toHaveLength(1);
    act(() => { opened[0].moveTo([-46.33, -23.96]); opened[0].emit('moveend'); });
    expect(opened).toHaveLength(1);
    act(() => { opened[0].moveTo([-47.06, -22.9]); opened[0].emit('moveend'); });
    await waitFor(() => expect(sources()).toEqual(['pmtiles://' + ARCHIVE, PUBLIC]));
    expect(opened[1].center).toEqual([-47.06, -22.9]);
  });

  it('um destino escolhido fora da região troca o mapa já aberto', async () => {
    const { rerender } = render(createElement(RideCityMap, { points: [SAUDE] }));
    await waitFor(() => expect(opened).toHaveLength(1));
    act(() => opened[0].load());
    rerender(createElement(RideCityMap, { points: [SAUDE, { lat: -22.9, lng: -47.06 }] }));
    await waitFor(() => expect(sources()).toEqual(['pmtiles://' + ARCHIVE, PUBLIC]));
  });

  it('um aparelho que não desenha mapas não tenta a segunda fonte', async () => {
    fakeLibrary(undefined);
    loadMap.mockRejectedValue(new Error('WebGL2'));
    render(createElement(RideCityMap, { points: [] }));
    expect(await screen.findByText(/Mapa indisponível/)).toBeVisible();
    expect(loadMap).toHaveBeenCalledOnce();
  });
});

it('a tela da corrida só pede o mapa depois do toque', async () => {
  render(createElement(RideMapOnDemand, { label: 'Percurso', points: [SAUDE] }));
  expect(loadMap).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Ver mapa' }));
  await waitFor(() => expect(opened).toHaveLength(1));
});

describe('gerador do arquivo', () => {
  const script = readFileSync('maps/metro.sh', 'utf8');
  it('cobre a mesma região que o aplicativo e inclui todas as camadas desenhadas', () => {
    expect(/^BOUNDS='(.+)'$/m.exec(script)?.[1].split(',').map(Number)).toEqual([...METRO_BOUNDS]);
    const drawn = cityMapStyle().layers.flatMap(layer => 'source-layer' in layer && layer.source === 'city' ? [layer['source-layer']] : []);
    expect(/^LAYERS='(.+)'$/m.exec(script)?.[1].split(',')).toEqual([...new Set(drawn)].sort());
  });
});

it('nenhuma tela usa o mapa antigo', () => {
  const screens = import.meta.glob(['../../pages/**/*.{ts,tsx}', '../../components/**/*.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });
  const users = Object.entries(screens).filter(([, source]) => /from '.*\/LocalRideMap'|import\('.*\/LocalRideMap'\)/.test(source as string));
  expect(Object.keys(screens).length).toBeGreaterThan(100);
  expect(users).toEqual([]);
});
