import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RideCityMap from '../../../components/mobility/RideCityMap';

// Plan CP-08: how the car moves on the map. The map library is a stub; frames are given by hand.
const loadMap = vi.hoisted(() => vi.fn());
vi.mock('../../../components/mobility/rideMapLibrary', () => ({ loadMap }));

let frames: ((now: number) => void)[] = [];
let reduced = false;
let inSight = true;
const markers: { element: HTMLElement; at: [number, number]; heading: number | null; on: boolean }[] = [];
const listeners = new Map<string, ((event: object) => void)[]>();
const fitBounds = vi.fn();
const remove = vi.fn();
const point = [{ lat: -23.61, lng: -46.63 }];
const car = () => markers.find(marker => marker.on && marker.element.className === 'ride-city-car');
const frame = (now: number) => act(() => { const due = frames; frames = []; due.forEach(run => run(now)); });

beforeEach(() => {
  frames = [];
  reduced = false;
  inSight = true;
  markers.length = 0;
  listeners.clear();
  fitBounds.mockClear();
  vi.stubGlobal('requestAnimationFrame', (run: (now: number) => void) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const none = () => undefined;
  loadMap.mockResolvedValue({
    Map: class {
      painter = {};
      keyboard = { disableRotation: none };
      touchZoomRotate = { disableRotation: none };
      cooperativeGestures = { enable: none, disable: none };
      addControl = none;
      getSource = () => ({ setData: none });
      getContainer = () => ({ clientHeight: 300, clientWidth: 420 });
      getBounds = () => ({ contains: () => inSight });
      fitBounds = fitBounds;
      remove = remove;
      once = (_name: string, run: () => void) => run();
      on = (name: string, run: (event: object) => void) => listeners.set(name, [...(listeners.get(name) ?? []), run]);
      off = (name: string, run: (event: object) => void) => listeners.set(name, (listeners.get(name) ?? []).filter(other => other !== run));
    },
    LngLatBounds: class { extend() { return this; } isEmpty() { return false; } },
    Marker: class {
      own: (typeof markers)[number];
      constructor({ element }: { element: HTMLElement }) { this.own = { element, at: [0, 0], heading: null, on: false }; markers.push(this.own); }
      setLngLat(at: [number, number]) { this.own.at = at; return this; }
      getLngLat() { return { lng: this.own.at[0], lat: this.own.at[1] }; }
      setRotation(heading: number) { this.own.heading = heading; return this; }
      addTo() { this.own.on = true; return this; }
      remove() { this.own.on = false; }
    },
    NavigationControl: class {},
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const open = async () => {
  const view = render(<RideCityMap points={point} vehicle={{ lat: -23.62, lng: -46.63, heading: 90 }} />);
  await waitFor(() => expect(car()).toBeDefined());
  return { ...view, move: (vehicle: { lat: number; lng: number; heading?: number | null } | null) => view.rerender(<RideCityMap points={point} vehicle={vehicle} />) };
};

it('appears where it is and then glides from one position to the next', async () => {
  const { move } = await open();
  expect(car()).toMatchObject({ at: [-46.63, -23.62], heading: 90 });
  move({ lat: -23.618, lng: -46.63 });
  expect(car()?.at[1]).toBe(-23.62);
  frame(1_000);
  frame(1_000 + 1_750);
  expect(car()?.at[1]).toBeCloseTo(-23.619, 6);
  // The next position arrives half way: it goes on from where it is drawn
  move({ lat: -23.617, lng: -46.63 });
  expect(car()?.at[1]).toBeCloseTo(-23.619, 6);
  frame(5_000);
  frame(9_000);
  expect(car()?.at).toEqual([-46.63, -23.617]);
  expect(frames).toHaveLength(0);
  expect(car()?.heading).toBe(90);
  expect(markers.filter(marker => marker.element.className === 'ride-city-car')).toHaveLength(1);
});

it('jumps without an animation for who asked for less movement, and when it was far away', async () => {
  const { move } = await open();
  move({ lat: -23.6, lng: -46.63 });
  expect(car()?.at[1]).toBe(-23.6);
  reduced = true;
  move({ lat: -23.601, lng: -46.63 });
  expect(car()?.at[1]).toBe(-23.601);
  expect(frames).toHaveLength(0);
});

it('stays in sight, except while the person looks at another part of the map', async () => {
  const { move } = await open();
  fitBounds.mockClear();
  move({ lat: -23.619, lng: -46.63 });
  expect(fitBounds).not.toHaveBeenCalled();
  inSight = false;
  move({ lat: -23.618, lng: -46.63 });
  expect(fitBounds).toHaveBeenCalledTimes(1);
  act(() => listeners.get('movestart')?.forEach(run => run({ originalEvent: new Event('touchstart') })));
  move({ lat: -23.617, lng: -46.63 });
  expect(fitBounds).toHaveBeenCalledTimes(1);
});

it('leaves the map when there is no position any more', async () => {
  const { move, unmount } = await open();
  move(null);
  expect(car()).toBeUndefined();
  unmount();
  expect(remove).toHaveBeenCalled();
});
