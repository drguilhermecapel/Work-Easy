import type { Map as LibreMap } from 'maplibre-gl';

export interface MapSuggestion {
  label: string;
  context: string;
  lat: number;
  lng: number;
}

const normalize = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// Search only already downloaded tiles. Names and positions are approximate, especially on
// long streets. The passenger must check the pin, and we never infer a house number here.
export function visibleMapSuggestions(map: LibreMap, query: string): MapSuggestion[] {
  const text = normalize(query);
  if (text.length < 3 || !map.getSource('city')) return [];
  const center = map.getCenter();
  const bounds = map.getBounds();
  const longitudeScale = Math.cos(center.lat * Math.PI / 180);
  const results = new Map<string, { distance: number; item: MapSuggestion }>();

  for (const sourceLayer of ['poi', 'place', 'transportation_name']) {
    for (const feature of map.querySourceFeatures('city', { sourceLayer })) {
      const name = feature.properties['name:pt'] ?? feature.properties.name;
      if (typeof name !== 'string' || !normalize(name).includes(text)) continue;
      const label = name.trim().slice(0, 120);
      const geometry = feature.geometry;
      const street = sourceLayer === 'transportation_name';
      const add = ([lng, lat]: number[]) => {
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !bounds.contains([lng, lat])) return;
        // A street may cross several tiles. Retain a single visible point near the center.
        const key = street ? label : [label, lat.toFixed(4), lng.toFixed(4)].join('|');
        const distance = ((lng - center.lng) * longitudeScale) ** 2 + (lat - center.lat) ** 2;
        if (distance >= (results.get(key)?.distance ?? Infinity)) return;
        const context = street ? 'Trecho da via no mapa' : 'Nesta região do mapa';
        results.set(key, { distance, item: { label, context, lat, lng } });
      };
      if (geometry.type === 'Point') add(geometry.coordinates);
      if (geometry.type === 'LineString') geometry.coordinates.forEach(add);
      if (geometry.type === 'MultiLineString') geometry.coordinates.forEach((line: number[][]) => line.forEach(add));
    }
  }
  return [...results.values()].sort((a, b) => a.distance - b.distance).slice(0, 5).map(result => result.item);
}
