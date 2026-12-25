import areasData from './areas.json';
import { groupAreas } from './groups.mjs';
import { AREA_ICONS, FALLBACK_ICON } from './icons';
import type { Area, Occupation, OccupationPolicy } from './types';

// areas.json is the light index the home, search and category pages need on
// first load. policies.json holds the per-occupation rules and is loaded only
// by the pages that show them.

export const AREAS: Area[] = areasData.areas.map(area => ({
  slug: area.slug,
  name: area.name,
  description: area.description,
  icon: AREA_ICONS[area.icon] ?? FALLBACK_ICON,
  occupations: area.occupations.map(o => ({ ...o, areaSlug: area.slug })),
}));

export const OCCUPATIONS: Occupation[] = AREAS.flatMap(area => area.occupations);

const areasBySlug = new Map(AREAS.map(area => [area.slug, area]));
const occupationsBySlug = new Map(OCCUPATIONS.map(o => [o.slug, o]));

export const findArea = (slug: string | null | undefined): Area | undefined =>
  slug ? areasBySlug.get(slug) : undefined;

export const findOccupation = (slug: string | null | undefined): Occupation | undefined =>
  slug ? occupationsBySlug.get(slug) : undefined;

export const CATEGORIES = groupAreas(AREAS);

type Policies = Record<string, OccupationPolicy>;

// The rules are loaded per area (policiesByArea.ts cuts policies.json at build time): the page of a
// service or an area reads one small module instead of the 1.8 MB of every rule.
const areaPolicies = new Map<string, Promise<Policies>>();
const FORGET_MS = 2_000;

// The table of loaders (one per area), imported once
let loaderTable: Promise<(typeof import('virtual:policies-by-area'))['default']> | undefined;
const loaders = () => {
  if (!loaderTable) {
    const table = import('virtual:policies-by-area').then(module => module.default);
    table.catch(() => {
      loaderTable = undefined;
    });
    loaderTable = table;
  }
  return loaderTable;
};

/**
 * The policies of the occupations of one area, loaded once on demand. Pair with React's `use` inside a
 * Suspense boundary. An unknown area gives an empty set. A failed load is forgotten: the next ask tries again.
 */
export const loadAreaPolicies = (areaSlug: string): Promise<Policies> => {
  let promise = areaPolicies.get(areaSlug);
  if (!promise) {
    promise = loaders().then(async table => {
      const load = table[areaSlug];
      return load ? (await load()).default : {};
    });
    // A chunk that failed to load (offline, a deploy in the middle) must not stay failed for the whole session. It is
    // forgotten a moment later, not at once: React's `use` asks again on every try to draw the page, without a pause
    promise.catch(() => setTimeout(() => areaPolicies.delete(areaSlug), FORGET_MS));
    areaPolicies.set(areaSlug, promise);
  }
  return promise;
};

let allPolicies: Promise<Policies> | undefined;

/**
 * Every policy: the areas are fetched together and merged. For the few screens that need rules of
 * occupations of several areas (the care line, the registry of a provider); a page about one area or
 * one service uses loadAreaPolicies.
 */
export const loadPolicies = (): Promise<Policies> => {
  if (!allPolicies) {
    const promise = loaders().then(async table => {
      const parts = await Promise.all(Object.keys(table).map(slug => loadAreaPolicies(slug)));
      return Object.assign({}, ...parts) as Policies;
    });
    promise.catch(() => {
      allPolicies = undefined;
    });
    allPolicies = promise;
  }
  return allPolicies;
};
