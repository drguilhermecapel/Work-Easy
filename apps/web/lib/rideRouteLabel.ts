// A measured route as a person reads it: the labels of its two points (the region when a point is not
// shown to the viewer), then the distance and the minutes of the measurement. Never an identifier.

export interface MeasuredRoute {
  id: string;
  origin_area: string;
  destination_area: string;
  service_endpoint?: string | null;
  origin?: { label: string } | null;
  destination?: { label: string } | null;
  meters?: number | null;
  minutes?: number | null;
}

export const rideRouteLabel = (route: MeasuredRoute): string =>
  [
    `${route.origin?.label || route.origin_area} → ${route.destination?.label || route.destination_area}`,
    typeof route.meters === 'number' ? `${(route.meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km` : '',
    typeof route.minutes === 'number' ? `${route.minutes} min` : '',
  ]
    .filter(Boolean)
    .join(' · ');
