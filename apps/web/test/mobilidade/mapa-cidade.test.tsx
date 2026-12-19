import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Map as LibreMap } from 'maplibre-gl';
import RideCityMap from '../../components/mobility/RideCityMap';
import { cityMapRequest, cityMapStyle } from '../../components/mobility/rideCityStyle';
import { visibleMapSuggestions } from '../../components/mobility/rideMapSuggestions';

const loadMap = vi.hoisted(() => vi.fn());
vi.mock('../../components/mobility/rideMapLibrary', () => ({ loadMap }));

it('só permite baixar os dados públicos do mapa pela origem configurada', () => {
  const style = cityMapStyle();
  const url = 'https://tiles.openfreemap.org/planet';
  expect(style.sources.city).toEqual({ type: 'vector', url });
  expect(cityMapRequest(url)).toEqual({ url, credentials: 'same-origin', referrerPolicy: 'no-referrer' });
  for (const other of ['blob:' + url, url.replace('https:', 'http:'), url.replace('org', 'org.example'), url.replace('tiles', 'abc@tiles')])
    expect(() => cityMapRequest(other)).toThrow();
});

it('sugere nomes sem acentos no trecho visível e não duplica uma rua que cruza dois blocos do mapa', () => {
  const querySourceFeatures = vi.fn((_id: string, { sourceLayer }: { sourceLayer: string }) => {
    if (sourceLayer === 'transportation_name') return [
      { properties: { name: 'Rua da Estação' }, geometry: { type: 'LineString', coordinates: [[1, 1], [2, 1]] } },
      { properties: { name: 'Rua da Estação' }, geometry: { type: 'MultiLineString', coordinates: [[[0.5, 1], [1, 1]]] } },
    ];
    if (sourceLayer === 'poi') return [
      { properties: { name: 'Estação de metrô' }, geometry: { type: 'Point', coordinates: [0.2, 0.1] } },
      { properties: { name: 'Estação fora da região' }, geometry: { type: 'Point', coordinates: [99, 5] } },
    ];
    return [];
  });
  const map = {
    getSource: () => ({}), getBounds: () => ({ contains: ([lng]: number[]) => lng < 3 }),
    getCenter: () => ({ lat: 0, lng: 0 }), querySourceFeatures,
  } as unknown as LibreMap;
  expect(visibleMapSuggestions(map, 'es')).toEqual([]);
  expect(querySourceFeatures).not.toHaveBeenCalled();
  expect(visibleMapSuggestions(map, 'estacao')).toEqual([
    { label: 'Estação de metrô', context: 'Nesta região do mapa', lng: 0.2, lat: 0.1 },
    { label: 'Rua da Estação', context: 'Trecho da via no mapa', lng: 0.5, lat: 1 },
  ]);
});

function mapStub() {
  const listeners = new Map<string, (event: object) => void>();
  const emit = (name: string, event = {}) => listeners.get(name)?.(event);
  const setData = vi.fn();
  let center = [1, 2];
  const jumpTo = vi.fn(({ center: next }: { center: number[] }) => { center = next; emit('moveend'); });
  const move = (next: number[], originalEvent: Event) => { center = next; emit('moveend', { originalEvent }); };
  const remove = vi.fn();
  const noOp = () => {};
  const markerElements: HTMLElement[] = [];
  loadMap.mockResolvedValue({
    Map: class {
      painter = {};
      keyboard = { disableRotation: noOp };
      touchZoomRotate = { disableRotation: noOp };
      cooperativeGestures = { enable: noOp, disable: noOp };
      addControl = noOp;
      getZoom = () => 15;
      getSource = () => ({ setData });
      getCenter = () => ({ lng: center[0], lat: center[1] });
      getContainer = () => ({ clientHeight: 300, clientWidth: 420 });
      fitBounds = noOp;
      jumpTo = jumpTo;
      remove = remove;
      once = (_name: string, cb: () => void) => cb();
      on = (name: string, cb: (event: object) => void) => listeners.set(name, cb);
      off = (name: string) => listeners.delete(name);
    },
    LngLatBounds: class { extend = noOp; isEmpty = () => false; },
    Marker: class {
      constructor({ element }: { element: HTMLElement }) { markerElements.push(element); }
      setLngLat() { return this; }
      addTo() { return this; }
      remove = noOp;
    },
    NavigationControl: class {},
  });
  return { emit, move, jumpTo, setData, remove, markerElements };
}

it('o zoom sem deslocamento não escolhe o centro inicial nem substitui uma sugestão aproximada', async () => {
  const map = mapStub();
  const onPick = vi.fn();
  const { rerender } = render(<RideCityMap points={[]} picking onPick={onPick} />);
  await waitFor(() => expect(map.setData).toHaveBeenCalled());
  act(() => map.emit('moveend', { originalEvent: new MouseEvent('click') }));
  expect(onPick).not.toHaveBeenCalled();

  const street = { label: 'Avenida Aratãs', lat: -23.61036, lng: -46.66174, approximate: true };
  rerender(<RideCityMap points={[street]} picking onPick={onPick} />);
  act(() => map.move([street.lng, street.lat + 1e-10], new MouseEvent('click')));
  act(() => map.emit('moveend', { originalEvent: new KeyboardEvent('keydown', { key: '-' }) }));
  expect(onPick).not.toHaveBeenCalled();

  act(() => map.move([street.lng, -23.6102], new Event('touchend')));
  act(() => map.emit('moveend', { originalEvent: new MouseEvent('click') }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith({ lng: street.lng, lat: -23.6102 });
  act(() => map.emit('click', { lngLat: [street.lng, -23.6102] }));
  expect(onPick).toHaveBeenCalledTimes(2);
});

it('o ponto vem de toque ou movimento da pessoa, nunca do centro inicial ou de uma atualização pelo GPS', async () => {
  const map = mapStub();
  const onPick = vi.fn();
  const { rerender, unmount } = render(<RideCityMap points={[]} picking onPick={onPick} />);
  await waitFor(() => expect(map.setData).toHaveBeenCalled());
  expect(onPick).not.toHaveBeenCalled();
  rerender(<RideCityMap points={[{ lat: 4, lng: 5 }]} picking onPick={onPick} />);
  expect(map.jumpTo).toHaveBeenCalledWith({ center: [5, 4], zoom: 16 });
  expect(onPick).not.toHaveBeenCalled();
  act(() => map.emit('click', { lngLat: [6, 7] }));
  expect(onPick).toHaveBeenCalledWith({ lat: 7, lng: 6 });
  rerender(<RideCityMap points={[{ lat: 7, lng: 6 }]} picking onPick={onPick} />);
  expect(map.jumpTo).toHaveBeenCalledTimes(2);
  act(() => map.move([6.001, 7], new KeyboardEvent('keydown', { key: 'ArrowRight' })));
  expect(onPick).toHaveBeenLastCalledWith({ lat: 7, lng: 6.001 });
  expect(onPick).toHaveBeenCalledTimes(2);
  const points = [{ lat: 7, lng: 6 }, { lat: 9, lng: 8 }];
  rerender(<RideCityMap points={points} />);
  expect(map.markerElements.map(el => el.textContent)).toEqual(['A', 'B']);
  expect(map.setData).toHaveBeenLastCalledWith({ type: 'FeatureCollection', features: [] });
  act(() => map.emit('click', { lngLat: [10, 11] }));
  expect(onPick).toHaveBeenCalledTimes(2);
  rerender(<RideCityMap points={points} route={[[6, 7], [8, 9]]} />);
  expect(map.setData).toHaveBeenLastCalledWith(expect.objectContaining({ geometry: { type: 'LineString', coordinates: [[6, 7], [8, 9]] } }));
  unmount();
  expect(map.remove).toHaveBeenCalled();
});

it('com campo vazio, tocar no mapa aberto propõe um ponto mas arrastar só muda a vista', async () => {
  const map = mapStub();
  const onPick = vi.fn();
  render(<RideCityMap points={[]} onPick={onPick} />);
  await waitFor(() => expect(map.setData).toHaveBeenCalled());
  act(() => map.emit('moveend', { originalEvent: new MouseEvent('mouseup') }));
  expect(onPick).not.toHaveBeenCalled();
  act(() => map.emit('click', { lngLat: [1.123456789, 2] }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith({ lat: 2, lng: 1.123457 });
});

it('um aparelho sem WebGL ainda recebe alternativas e pode tentar de novo', async () => {
  const map = mapStub();
  loadMap.mockRejectedValueOnce(new Error('WebGL'));
  render(<RideCityMap points={[]} />);
  expect(await screen.findByText(/Use o GPS ou digite o endereço/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  await waitFor(() => expect(map.setData).toHaveBeenCalled());
  expect(screen.queryByText(/Mapa indisponível/)).toBeNull();
});
