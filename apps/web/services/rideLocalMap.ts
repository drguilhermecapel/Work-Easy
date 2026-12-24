import { db, invokeFunction, nullable, unwrap, unwrapMaybe } from './client';
import type { RidePoint } from './rideRoutes';
export type Geometry = { type: 'LineString'; coordinates: [number, number][] };
export interface RouteDetail {
  geometry: Geometry | null;
  stops: RidePoint[];
  instruction: string | null;
  meters: number | null;
  minutes: number | null;
  source: string | null;
}
export interface ClassOption {
  code: string;
  label: string;
  seats: number;
  tools: boolean;
  accessible: boolean;
  fare_cents: number;
  approach_minutes: number | null;
  duration_minutes: number | null;
  available: boolean;
  observed_at: string;
}
export interface SavedPlace {
  id: string;
  kind: 'favorite' | 'recent';
  point: RidePoint;
  /** Casa or Trabalho on a favorite (plan CP-02); absent on older servers. */
  tag?: 'casa' | 'trabalho' | null;
}
export interface PassengerUpdates {
  external_available: boolean;
  forward: boolean;
  items: {
    leg_id: string;
    seq: number;
    event: string;
    created_at: string;
    pickup_at: string;
    search_deadline: string;
  }[];
}
export async function searchRidePlaces(search: string, area?: string) {
  return unwrap<(RidePoint & { osm_type: string; osm_id: number; area: string; kind: string })[]>(
    await db().rpc('ride_search_places', { p_search: search, p_area: area || undefined }),
  );
}
/** A place found by the address search of the server (ride-geocode), anywhere in the world. */
export interface WorldPlace extends RidePoint {
  /** District, city, state and country, as far as the geocoder knows them. */
  context: string;
  osm_type: string;
  osm_id: number;
  /** The served area of the WorkEasy network the point is in, or null outside all of them. */
  area: string | null;
  approximate?: boolean;
  source?: 'geoapify';
}
// Leave time for the authenticated proxy to finish before aborting the request.
const GEOCODE_TIMEOUT_MS = 15000;
/** Places matching the text anywhere in the world; `near` only ranks the nearest first. */
export async function searchWorldPlaces(search: string, near?: { lat: number; lng: number } | null) {
  const body: Record<string, unknown> = { q: search, provider: 'geoapify' };
  if (near) body.near = near;
  return (await invokeFunction<{ places: WorldPlace[] }>('ride-geocode', body, GEOCODE_TIMEOUT_MS)).places;
}
/** Check coverage in WorkEasy's own polygons. No label, reverse geocoding or third-party request. */
export async function getRidePointAreas(points: Pick<RidePoint, 'lat' | 'lng'>[]) {
  const response = await invokeFunction<{ areas: (string | null)[] }>('ride-geocode', {
    area_points: points.map(({ lat, lng }) => ({ lat, lng })),
  });
  return response.areas;
}
/** The address nearest to a point, or null when none is known there. */
export async function reverseWorldPlace(point: { lat: number; lng: number }) {
  return (await invokeFunction<{ places: WorldPlace[] }>('ride-geocode', { point, provider: 'geoapify' }, GEOCODE_TIMEOUT_MS)).places[0] ?? null;
}
export async function listMyRidePlaces() {
  return unwrap<SavedPlace[]>(await db().rpc('ride_my_places'));
}
export async function storeRidePlace(kind: SavedPlace['kind'], point: RidePoint) {
  return unwrap<string>(await db().rpc('ride_store_place', { p_kind: kind, p_point: { ...point } }));
}
export async function forgetRidePlace(id: string) {
  const { error } = await db().rpc('ride_forget_place', { p_id: id });
  if (error) throw error;
}
export async function setRouteWaypoints(routeId: string, stops: RidePoint[], instruction: string) {
  const { error } = await db().rpc('ride_route_waypoints', {
    p_route: routeId,
    p_stops: stops.map((p) => ({ ...p })),
    p_instruction: instruction,
  });
  if (error) throw error;
}
export async function measureAutomaticRoute(routeId: string) {
  return invokeFunction<{ verified: boolean }>('ride-route-measure', { route_id: routeId });
}
export async function getRouteDetail(routeId: string) {
  return unwrapMaybe<RouteDetail>(await db().rpc('ride_route_detail', { p_route: routeId }));
}
export async function getClassOptions(routeId: string, departure: string | null) {
  return unwrap<ClassOption[]>(
    await db().rpc('ride_class_options', { p_route: routeId, p_departure: nullable(departure) }),
  );
}
export async function chooseRideClass(routeId: string, code: string, departure: string | null) {
  const { error } = await db().rpc('ride_choose_class', {
    p_route: routeId,
    p_code: code,
    p_departure: nullable(departure),
  });
  if (error) throw error;
}
export async function getPassengerUpdates(forward?: boolean) {
  return unwrap<PassengerUpdates>(await db().rpc('ride_passenger_updates', { p_forward: forward }));
}
