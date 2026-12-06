import { useEffect, useId, useRef, useState } from 'react';
import type { GeoJSONSource, Map as LibreMap, StyleSpecification, VectorTileSource } from 'maplibre-gl';
import SampleMapPreview from './SampleMapPreview';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

interface Point { lat: number; lng: number; label?: string }
interface Props {
  points: Point[];
  route?: [number, number][];
  onPick?: (point: Point) => void;
  label?: string;
  featured?: boolean;
}

let library: Promise<typeof import('maplibre-gl')> | undefined;
function loadMap() {
  if (!library) {
    const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, stencil: true });
    if (!gl) return Promise.reject(new Error('WebGL2 indisponível.'));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  library ??= Promise.all([
    import('maplibre-gl'), import('pmtiles'), import('maplibre-gl/dist/maplibre-gl.css'),
  ]).then(([lib, { Protocol }]) => {
    lib.setWorkerUrl(workerUrl);
    lib.addProtocol('pmtiles', new Protocol().tile);
    return lib;
  }).catch(error => { library = undefined; throw error; });
  return library;
}

const sampleCenter: [number, number] = [-46.639, -23.6195];
// Same bounds as the bundled Saúde extract (maps/README.md).
const sampleBounds: [number, number, number, number] = [-46.643, -23.623, -46.635, -23.616];
const emptyLine = { type: 'FeatureCollection' as const, features: [] };
const emptyRoute: [number, number][] = [];
function mapStyle(featured: boolean): StyleSpecification {
  const asset = (featured ? undefined : import.meta.env.VITE_RIDE_PMTILES_PATH) || '/maps/saude.pmtiles';
  const archive = new URL(asset, window.location.href);
  if (archive.origin !== window.location.origin || archive.username || archive.password) {
    throw new Error('O mapa deve ser servido pela mesma origem.');
  }
  return {
    version: 8,
    sources: {
      local: { type: 'vector', url: 'pmtiles://' + archive.href },
      itinerary: { type: 'geojson', data: emptyLine },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#e9efe9' } },
      { id: 'parques', type: 'fill', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'green'], paint: { 'fill-color': '#c4dcbf' } },
      { id: 'agua', type: 'fill', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'water'], paint: { 'fill-color': '#b6d9ee' } },
      { id: 'edificios', type: 'fill', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'building'], paint: { 'fill-color': '#d9e0db' } },
      { id: 'bordas-vias', type: 'line', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'road'], paint: { 'line-color': '#c7d2cc', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 12] } },
      { id: 'vias', type: 'line', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'road'], paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 17, 10] } },
      { id: 'ruas', type: 'symbol', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'road'], minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['sans-serif'], 'text-size': 11, 'symbol-spacing': 220 },
        paint: { 'text-color': '#51635b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } },
      { id: 'locais', type: 'circle', source: 'local', 'source-layer': 'context', filter: ['==', 'kind', 'poi'], paint: { 'circle-radius': 2.5, 'circle-color': '#618778' } },
      { id: 'borda-trajeto', type: 'line', source: 'itinerary', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8 } },
      { id: 'trajeto', type: 'line', source: 'itinerary', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3e5ce5', 'line-width': 5 } },
    ],
  };
}

export function LocalRideMap({ points, route = emptyRoute, onPick, label = 'Mapa do trajeto', featured = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef<LibreMap | null>(null);
  const firstPoint = points[0];
  const [initialCenter] = useState<[number, number]>(() => firstPoint ? [firstPoint.lng, firstPoint.lat] : sampleCenter);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const caption = useId();
  // Update overlays for changed coordinates, even when a caller recreates arrays on render.
  const coordinates = JSON.stringify({ points, route });
  useEffect(() => {
    let active = true;
    let owned: LibreMap | undefined;
    const element = host.current;
    if (!element) return;
    void loadMap().then(lib => {
      if (!active) return;
      setReady(false);
      setError(false);
      owned = new lib.Map({
        container: element, style: mapStyle(featured), center: initialCenter, zoom: 15,
        maxBounds: featured ? sampleBounds : undefined,
        attributionControl: false, cooperativeGestures: true, maxZoom: 20,
        canvasContextAttributes: { antialias: false },
      });
      // MapLibre can return before initialization if the device runs out of GPU contexts.
      if (!owned.painter) {
        owned = undefined;
        element.replaceChildren();
        setError(true);
        return;
      }
      current.current = owned;
      owned.addControl(new lib.NavigationControl({ showCompass: false }), featured ? 'bottom-left' : 'top-right');
      owned.once('load', () => { if (active) setReady(true); });
      owned.on('error', () => { if (active) setError(true); });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; owned?.remove(); current.current = null; };
  }, [featured, initialCenter]);

  useEffect(() => {
    const map = current.current;
    if (!map || !ready) return;
    let active = true;
    const markers: import('maplibre-gl').Marker[] = [];
    const data = JSON.parse(coordinates) as { points: Point[]; route: [number, number][] };
    void loadMap().then(lib => {
      if (!active) return;
      const bounds = new lib.LngLatBounds();
      data.points.forEach((point, i) => {
        const marker = document.createElement('span');
        marker.className = featured
          ? 'grid h-8 w-8 place-items-center border-[3px] border-white font-bold text-white shadow-md ' +
            (i === 0 ? 'rounded-full bg-slate-900' : 'rounded-lg bg-primary')
          : 'flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-primary font-bold text-white shadow';
        marker.textContent = String(i + 1);
        marker.title = point.label || ('Ponto ' + (i + 1));
        markers.push(new lib.Marker({ element: marker }).setLngLat([point.lng, point.lat]).addTo(map));
        bounds.extend([point.lng, point.lat]);
      });
      data.route.forEach(p => bounds.extend(p));
      map.getSource<GeoJSONSource>('itinerary')?.setData(data.route.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: data.route } }
        : emptyLine);
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: 50, maxZoom: 17, duration: 0 });
      } else {
        const coverage = map.getSource<VectorTileSource>('local')?.bounds;
        if (coverage) map.fitBounds(coverage, { padding: 8, maxZoom: 16, duration: 0 });
      }
    });
    return () => { active = false; markers.forEach(marker => marker.remove()); };
  }, [coordinates, ready, featured]);

  useEffect(() => {
    const map = current.current;
    if (!ready || !map || !onPick) return;
    const pick = (e: import('maplibre-gl').MapMouseEvent) => onPick({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    map.on('click', pick);
    return () => { map.off('click', pick); };
  }, [onPick, ready]);

  return <figure className={featured ? 'ride-map-featured relative isolate' : 'space-y-2'} aria-labelledby={caption}>
    <figcaption id={caption} className={featured ? 'sr-only' : 'font-semibold'}>{label}</figcaption>
    <div className={featured
      ? 'ride-map-surface relative isolate h-64 w-full overflow-hidden bg-[#e9efe9] sm:h-80 lg:h-[26rem]'
      : 'relative h-64 w-full overflow-hidden rounded-xl border border-slate-300'}>
      <div ref={host} className="h-full w-full" inert={featured && error} />
      {featured && (!ready || error) && <SampleMapPreview points={points} route={route}>
        {error && <span role="status" className="absolute bottom-2 left-2 rounded-md bg-white/95 px-2 py-1 text-xs text-slate-700">Mapa estático</span>}
      </SampleMapPreview>}
    </div>
    {error && !featured && <p role="status">Mapa indisponível neste dispositivo ou recorte. Consulte os pontos do trajeto.</p>}
    {points.length > 0 && <ol className={featured ? 'sr-only' : 'list-decimal pl-6 text-sm'}>{points.map((p, i) =>
      <li key={i}>{p.label || `Ponto ${i + 1}`} · {p.lat.toFixed(5)}, {p.lng.toFixed(5)}</li>)}</ol>}
    {onPick && <button type="button" className="rounded-lg border px-3 py-2 font-semibold" disabled={!ready}
      onClick={() => { const center = current.current?.getCenter(); if (center) onPick({ lat: center.lat, lng: center.lng }); }}>
      Usar centro do mapa
    </button>}
    <p className={featured ? 'absolute bottom-1 right-1 rounded bg-white/95 px-1.5 py-0.5 text-[10px] text-slate-700' : 'text-xs text-slate-600'}>© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Colaboradores do OpenStreetMap</a> · ODbL</p>
  </figure>;
}
export default LocalRideMap;
