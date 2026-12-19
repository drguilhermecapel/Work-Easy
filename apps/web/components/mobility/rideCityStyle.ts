import type { ExpressionSpecification, RequestParameters, StyleSpecification } from 'maplibre-gl';

const provider = 'https://tiles.openfreemap.org';

// The style stays in the app. The TileJSON format can reference arbitrary servers.
// Never follow those references off the one permitted map origin.
export function cityMapRequest(url: string): RequestParameters {
  const resource = new URL(url);
  if (resource.protocol !== 'https:' || resource.origin !== provider || resource.username || resource.password) throw new Error('Origem de mapa inválida.');
  return { url, credentials: 'same-origin', referrerPolicy: 'no-referrer' };
}

const name: ExpressionSpecification = ['coalesce', ['get', 'name:pt'], ['get', 'name']];
const font = ['Noto Sans Regular'];
const roadWidth = (edge: number): ExpressionSpecification => [
  'interpolate', ['linear'], ['zoom'], 10, 0.5 + edge / 2,
  14, ['match', ['get', 'class'], ['path', 'track', 'service'], 1 + edge, 3 + edge],
  17, ['match', ['get', 'class'], ['path', 'track', 'service'], 4 + edge, ['minor', 'rail', 'transit'], 10 + edge, 16 + edge],
];
const label = { 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 };

// The names of the vector layers follow the OpenMapTiles schema, including the separate street-name layer.
export function cityMapStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: provider + '/fonts/{fontstack}/{range}.pbf',
    sources: {
      city: { type: 'vector', url: provider + '/planet' },
      itinerary: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': '#f0efeb' } },
      { id: 'vegetation', type: 'fill', source: 'city', 'source-layer': 'landcover',
        filter: ['in', 'class', 'wood', 'grass', 'farmland'], paint: { 'fill-color': '#d4e7ca' } },
      { id: 'parks', type: 'fill', source: 'city', 'source-layer': 'park', paint: { 'fill-color': '#c0e2cc' } },
      { id: 'water', type: 'fill', source: 'city', 'source-layer': 'water', paint: { 'fill-color': '#b3d9ee' } },
      { id: 'rivers', type: 'line', source: 'city', 'source-layer': 'waterway', paint: { 'line-color': '#b3d9ee', 'line-width': 2 } },
      { id: 'buildings', type: 'fill', source: 'city', 'source-layer': 'building', minzoom: 14,
        paint: { 'fill-color': '#e2e1df', 'fill-outline-color': '#d9d9d9' } },
      { id: 'road-border', type: 'line', source: 'city', 'source-layer': 'transportation',
        filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#d6dadc',
          'line-width': roadWidth(1.5) } },
      { id: 'road', type: 'line', source: 'city', 'source-layer': 'transportation',
        filter: ['==', '$type', 'LineString'], paint: {
          'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#fff3cf', ['rail', 'transit'], '#c5c9d0', '#ffffff'],
          'line-width': roadWidth(0) } },
      { id: 'route-halo', type: 'line', source: 'itinerary', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#fff', 'line-width': 9 } },
      { id: 'route', type: 'line', source: 'itinerary', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#3e5ce5', 'line-width': 5 } },
      { id: 'places', type: 'symbol', source: 'city', 'source-layer': 'place',
        layout: { 'text-field': name, 'text-font': font, 'text-size': 14, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 100], 'text-padding': 9 },
        paint: { ...label, 'text-color': '#303d5c' } },
      { id: 'sites', type: 'symbol', source: 'city', 'source-layer': 'poi', minzoom: 14,
        layout: { 'text-field': name, 'text-font': font, 'text-size': 11, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 100], 'text-padding': 11 },
        paint: { ...label, 'text-color': '#265475' } },
      { id: 'numbers', type: 'symbol', source: 'city', 'source-layer': 'housenumber', minzoom: 17,
        layout: { 'text-field': ['get', 'housenumber'], 'text-font': font, 'text-size': 11 },
        paint: { ...label, 'text-color': '#555d6e' } },
      { id: 'street-label', type: 'symbol', source: 'city', 'source-layer': 'transportation_name', minzoom: 12,
        layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': font, 'text-size': 12, 'symbol-spacing': 180 },
        paint: { ...label, 'text-color': '#4c5363' } },
    ],
  };
}
