import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { GeoJSONSource, Map as LibreMap, MapMouseEvent, MapMovementEvent } from 'maplibre-gl';
import { loadMap } from './rideMapLibrary';
import { cityMapRequest, cityMapStyle } from './rideCityStyle';
import { visibleMapSuggestions, type MapSuggestion } from './rideMapSuggestions';
import './ride-city-map.css';

interface Point { lat: number; lng: number; label?: string; marker?: string }
interface Props {
  /** In picker mode, pass the point to center on (e.g. a GPS result) or [] to explore the map. */
  points: Point[];
  label?: string;
  route?: [number, number][];
  picking?: boolean;
  onPick?: (point: Point) => void;
  query?: string;
  onSuggestions?: (suggestions: MapSuggestion[]) => void;
}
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
  const [failed, setFailed] = useState(false);
  return <section aria-label={label} className="ride-city-map">
    {failed ? <div role="status" className="px-4 text-center text-sm">
      <p>Mapa indisponível. Use o GPS ou digite o endereço.</p>
      <button type="button" className="mt-2 min-h-11 rounded-xl border border-field px-4 font-semibold"
        onClick={() => setFailed(false)}>Tentar de novo</button>
    </div> : <MapSurface {...props} onFailure={() => setFailed(true)} />}
  </section>;
}

function MapSurface({ points, route = [], picking, onPick, query = '', onSuggestions, onFailure }: Props & { onFailure: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [initialView] = useState(() => ({
    center: points.length ? [points[0].lng, points[0].lat] as const : [-46.6333, -23.5505] as const,
    zoom: points.length ? 16 : 11,
  }));
  const fail = useEffectEvent(onFailure);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let active = true;
    let owned: LibreMap | undefined;
    const unavailable = () => { if (active) fail(); };
    const timeout = window.setTimeout(unavailable, 15000);
    void loadMap().then(lib => {
      if (!active) return;
      const map = new lib.Map({
        container: element, style: cityMapStyle(), transformRequest: cityMapRequest,
        center: [...initialView.center], zoom: initialView.zoom, maxZoom: 20,
        attributionControl: false, dragRotate: false, touchPitch: false, renderWorldCopies: false,
        locale: {
          'Map.Title': 'Mapa interativo. Use as setas para mover e as teclas mais e menos para alterar o zoom.',
          'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar',
          'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl e a roda do mouse para ajustar o zoom',
          'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ e a roda do mouse para ajustar o zoom',
          'CooperativeGesturesHandler.MobileHelpText': 'Use dois dedos para mover o mapa',
        },
      });
      if (!map.painter) return unavailable();
      owned = map;
      map.keyboard.disableRotation();
      map.touchZoomRotate.disableRotation();
      map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
      map.on('error', unavailable);
      map.on('webglcontextlost', unavailable);
      map.once('load', () => {
        window.clearTimeout(timeout);
        if (active) setRuntime({ map, lib });
      });
    }).catch(unavailable);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      owned?.remove();
    };
  }, [initialView]);

  const coordinates = JSON.stringify({ points, route });
  useEffect(() => {
    if (!runtime) return;
    const { map, lib } = runtime;
    const data = JSON.parse(coordinates) as { points: Point[]; route: [number, number][] };
    const source = map.getSource<GeoJSONSource>('itinerary');
    source?.setData(!picking && data.route.length > 1
      ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: data.route } }
      : { type: 'FeatureCollection', features: [] });
    if (picking) {
      const target = data.points[0];
      const center = map.getCenter();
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
      map.fitBounds(bounds, { duration: 0, padding: 54, maxZoom: 16 });
    };
    fit();
    map.on('resize', fit);
    return () => { map.off('resize', fit); markers.forEach(marker => marker.remove()); };
  }, [runtime, coordinates, picking]);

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
      <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · ©{' '}
      <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · ©{' '}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
    </div>
  </>;
}
