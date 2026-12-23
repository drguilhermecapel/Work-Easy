import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { GeoJSONSource, Map as LibreMap, MapMouseEvent, MapMovementEvent, Marker } from 'maplibre-gl';
import { loadMap } from './rideMapLibrary';
import { cityMapRequest, cityMapStyle, firstMapSource, type MapSource } from './rideCityStyle';
import { visibleMapSuggestions, type MapSuggestion } from './rideMapSuggestions';
import './ride-city-map.css';

interface Point { lat: number; lng: number; label?: string; marker?: string }
interface Props {
  /** How close the map comes to the points at most; 13 shows a region of about 1 km. */
  zoom?: number;
  /** In picker mode, pass the point to center on (e.g. a GPS result) or [] to explore the map. */
  points: Point[];
  label?: string;
  route?: [number, number][];
  /** The car of the ride (plan CP-08): moves smoothly from one position to the next. */
  vehicle?: { lat: number; lng: number; heading?: number | null } | null;
  picking?: boolean;
  onPick?: (point: Point) => void;
  query?: string;
  onSuggestions?: (suggestions: MapSuggestion[]) => void;
}
/** The next position comes in 4 to 5 seconds; the car takes most of that time to get there. */
const GLIDE_MS = 3500;
/** More than about 500 m between two positions is not a movement to draw. */
const LEAP = 0.005;
/** After the person moves the map, how long it stays where they left it. */
const HANDS_OFF_MS = 20_000;
const stillMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
interface View { center: [number, number]; zoom: number }
/** How long our own map may take before the public one starts. */
const OWN_LIMIT_MS = 8000;
interface Runtime {
  map: LibreMap;
  lib: typeof import('maplibre-gl');
}

function centerPoint(map: LibreMap): Point {
  const { lat, lng } = map.getCenter();
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

// Mount only after the passenger agrees to load the map. Explicit user movement, not the initial
// view, creates a candidate. All marks and any measured geometry are rendered on the device.
export default function RideCityMap({ label = 'Mapa da viagem', ...props }: Props) {
  const [{ source, view }, setMap] = useState<{ source: MapSource | null; view?: View }>(() => ({ source: firstMapSource(props.points) }));
  // Our own map gives way to the public one a single time. A device that cannot draw gives way to nothing.
  const fail = (device: boolean, last?: View) => setMap({ source: source === 'own' && !device ? 'public' : null, view: last });
  return <section aria-label={label} className="ride-city-map">
    {!source ? <div role="status" className="px-4 text-center text-sm">
      <p>Mapa indisponível. Use o GPS ou digite o endereço.</p>
      <button type="button" className="mt-2 min-h-11 rounded-xl border border-field px-4 font-semibold"
        onClick={() => setMap({ source: firstMapSource(props.points), view })}>Tentar de novo</button>
    </div> : <MapSurface key={source} {...props} source={source} view={view} onFailure={fail} />}
  </section>;
}

interface SurfaceProps extends Props {
  source: MapSource;
  /** Where the map that failed was left, so that the pin of the next one stays on the same place. */
  view?: View;
  onFailure: (device: boolean, last?: View) => void;
}
function MapSurface({ points, zoom = 16, route = [], vehicle, picking, onPick, query = '', onSuggestions, source, view, onFailure }: SurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [initialView] = useState<View>(() => view ?? ({
    center: points.length ? [points[0].lng, points[0].lat] : [-46.6333, -23.5505],
    zoom: points.length ? zoom : 11,
  }));
  const resumed = useRef(!!view);
  const fail = useEffectEvent(onFailure);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let active = true;
    let owned: LibreMap | undefined;
    let timeout = 0;
    const stop = (device: boolean) => {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      const center = owned?.getCenter();
      fail(device, owned && center ? { center: [center.lng, center.lat], zoom: owned.getZoom() } : initialView);
    };
    const unavailable = () => stop(false);
    const incapable = () => stop(true);
    timeout = window.setTimeout(unavailable, source === 'own' ? OWN_LIMIT_MS : 15000);
    void loadMap().then(lib => {
      if (!active) return;
      const map = new lib.Map({
        container: element, style: cityMapStyle(source), transformRequest: cityMapRequest,
        center: initialView.center, zoom: initialView.zoom, maxZoom: 20,
        attributionControl: false, dragRotate: false, touchPitch: false, renderWorldCopies: false,
        locale: {
          'Map.Title': 'Mapa interativo. Use as setas para mover e as teclas mais e menos para alterar o zoom.',
          'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar',
          'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl e a roda do mouse para ajustar o zoom',
          'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ e a roda do mouse para ajustar o zoom',
          'CooperativeGesturesHandler.MobileHelpText': 'Use dois dedos para mover o mapa',
        },
      });
      if (!map.painter) return incapable();
      owned = map;
      map.keyboard.disableRotation();
      map.touchZoomRotate.disableRotation();
      map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
      map.on('error', unavailable);
      // Past the edge of our archive there is nothing to draw: the public map goes on from the same place
      if (source === 'own') map.on('moveend', () => { if (firstMapSource([map.getCenter()]) === 'public') unavailable(); });
      map.on('webglcontextlost', incapable);
      map.once('load', () => {
        window.clearTimeout(timeout);
        if (active) setRuntime({ map, lib });
      });
    }).catch(incapable);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      owned?.remove();
    };
  }, [initialView, source]);

  const coordinates = JSON.stringify({ points, route });
  const car = useRef<{ marker: Marker; at: [number, number] } | null>(null);
  const refit = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!runtime) return;
    const { map, lib } = runtime;
    const data = JSON.parse(coordinates) as { points: Point[]; route: [number, number][] };
    if (source === 'own' && firstMapSource(data.points) === 'public') return fail(false);
    const itinerary = map.getSource<GeoJSONSource>('itinerary');
    itinerary?.setData(!picking && data.route.length > 1
      ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: data.route } }
      : { type: 'FeatureCollection', features: [] });
    if (!picking) resumed.current = false;
    if (picking) {
      const target = data.points[0];
      const center = map.getCenter();
      if (resumed.current) return void (resumed.current = false);
      if (target && (Math.abs(target.lat - center.lat) > 0.000001 || Math.abs(target.lng - center.lng) > 0.000001)) {
        map.jumpTo({ center: [target.lng, target.lat], zoom: Math.max(16, map.getZoom()) });
      }
      return;
    }
    const bounds = new lib.LngLatBounds();
    const markers = data.points.map((point, i) => {
      const pin = document.createElement('span');
      const letter = point.marker || String.fromCharCode(65 + i);
      pin.className = 'ride-city-marker' + (letter === 'B' ? ' is-destination' : '');
      pin.textContent = letter;
      pin.title = point.label || letter;
      bounds.extend([point.lng, point.lat]);
      return new lib.Marker({ element: pin }).setLngLat([point.lng, point.lat]).addTo(map);
    });
    data.route.forEach(point => bounds.extend(point));
    const fit = () => {
      // The expanded form temporarily hides the map. Refit the trip when it becomes visible again.
      const { clientHeight, clientWidth } = map.getContainer();
      if (bounds.isEmpty() || clientHeight < 120 || clientWidth < 120) return;
      const view = new lib.LngLatBounds();
      view.extend(bounds);
      if (car.current) view.extend(car.current.at);
      // The credit and the sheet cover the bottom of the map: the car stays above them
      map.fitBounds(view, { duration: 0, padding: car.current ? { top: 48, right: 64, bottom: 100, left: 48 } : 54, maxZoom: zoom });
    };
    fit();
    map.on('resize', fit);
    refit.current = fit;
    return () => { refit.current = null; map.off('resize', fit); markers.forEach(marker => marker.remove()); };
  }, [runtime, coordinates, picking, source, zoom]);

  const place = JSON.stringify(vehicle ? [vehicle.lng, vehicle.lat, vehicle.heading ?? null] : null);
  const touched = useRef(0);
  useEffect(() => {
    if (!runtime) return;
    const { map } = runtime;
    const move = (event: MapMovementEvent) => { if (event.originalEvent) touched.current = Date.now(); };
    map.on('movestart', move);
    return () => { map.off('movestart', move); car.current?.marker.remove(); car.current = null; };
  }, [runtime]);
  useEffect(() => {
    if (!runtime) return;
    const { map, lib } = runtime;
    const next = JSON.parse(place) as [number, number, number | null] | null;
    if (!next) {
      car.current?.marker.remove();
      car.current = null;
      return;
    }
    const [lng, lat, heading] = next;
    const first = !car.current;
    if (!car.current) {
      const element = document.createElement('span');
      element.className = 'ride-city-car';
      car.current = { marker: new lib.Marker({ element, rotationAlignment: 'map' }).setLngLat([lng, lat]).addTo(map), at: [lng, lat] };
    }
    const { marker } = car.current;
    if (heading !== null) marker.setRotation(heading);
    car.current.at = [lng, lat];
    // Keeps the car in sight, unless the person is looking somewhere else
    if (first || (Date.now() - touched.current > HANDS_OFF_MS && !map.getBounds().contains([lng, lat]))) refit.current?.();
    const from = marker.getLngLat();
    if (first || stillMotion() || Math.abs(from.lng - lng) > LEAP || Math.abs(from.lat - lat) > LEAP) {
      marker.setLngLat([lng, lat]);
      return;
    }
    let frame = 0;
    let started = 0;
    const step = (now: number) => {
      started ||= now;
      const done = Math.min(1, (now - started) / GLIDE_MS);
      marker.setLngLat([from.lng + (lng - from.lng) * done, from.lat + (lat - from.lat) * done]);
      if (done < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [runtime, place]);

  const pick = useEffectEvent((point: Point) => onPick?.(point));
  const canPick = !!onPick;
  useEffect(() => {
    if (!runtime) return;
    const { map } = runtime;
    if (picking) map.cooperativeGestures.disable();
    else map.cooperativeGestures.enable();
    if (!canPick) return;
    // Zoom controls also emit moveend. Keep the selected address until the pin changes location.
    let previous = centerPoint(map);
    const move = (event: MapMovementEvent) => {
      const next = centerPoint(map);
      const moved = next.lat !== previous.lat || next.lng !== previous.lng;
      previous = next;
      if (moved && event.originalEvent) pick(next);
    };
    const click = (event: MapMouseEvent) => {
      map.jumpTo({ center: event.lngLat });
      pick(centerPoint(map));
    };
    if (picking) map.on('moveend', move);
    map.on('click', click);
    return () => { map.off('moveend', move); map.off('click', click); };
  }, [runtime, picking, canPick]);

  const suggest = useEffectEvent((items: MapSuggestion[]) => onSuggestions?.(items));
  const suggestionsEnabled = !!onSuggestions;
  useEffect(() => {
    if (!runtime || !suggestionsEnabled || query.trim().length < 3) return;
    const { map } = runtime;
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => suggest(visibleMapSuggestions(map, query)), 200);
    };
    refresh();
    map.on('idle', refresh);
    return () => {
      map.off('idle', refresh);
      window.clearTimeout(timer);
      suggest([]);
    };
  }, [runtime, query, suggestionsEnabled]);

  return <>
    <div className="ride-city-surface" ref={host} />
    {!runtime && <p role="status" className="relative text-sm font-semibold">Carregando mapa…</p>}
    {runtime && picking && <MapPin aria-hidden="true" size={44} strokeWidth={1.75} className="ride-city-pin" />}
    <div className="ride-city-credit">
      {source === 'public' && <><a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · </>}©{' '}
      <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · ©{' '}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
    </div>
  </>;
}
