import areasData from './areas.json';
import { groupAreas } from './groups.mjs';
import { AREA_ICONS, FALLBACK_ICON } from './icons';
import type { Area, Occupation, OccupationPolicy } from './types';

// areas.json is the light index the home, search and category pages need on
// first load. policies.json holds the per-occupation rules and is loaded only
// by the pages that show them.

// A service that left the catalog stays in areas.json with "active": false (DD252): out of every list, search and
// page here, and its name still known to the requests, bookings and profiles that already use it.
// "into" names the main service it became part of (DD253): its old names find that one, and its old links open it.
interface AreaData {
  slug: string;
  name: string;
  description: string;
  icon: string;
  occupations: Array<Omit<Occupation, 'areaSlug' | 'aliases' | 'family'> & { family?: string; active?: boolean; into?: string }>;
}
const areasInFile: AreaData[] = areasData.areas;

const mergedInto = new Map<string, string>();
const aliases = new Map<string, string[]>();
for (const { slug, name, synonyms, into } of areasInFile.flatMap(area => area.occupations)) {
  if (!into) continue;
  mergedInto.set(slug, into);
  aliases.set(into, [...(aliases.get(into) ?? []), name, ...synonyms]);
}

const inArea = (area: AreaData, active: boolean): Occupation[] =>
  area.occupations
    .filter(item => (item.active !== false) === active)
    .map(({ slug, name, synonyms, family = '' }) => ({ slug, name, synonyms, family, areaSlug: area.slug, aliases: aliases.get(slug) }));

export const AREAS: Area[] = areasInFile.map(area => ({
  slug: area.slug,
  name: area.name,
  description: area.description,
  icon: AREA_ICONS[area.icon] ?? FALLBACK_ICON,
  occupations: inArea(area, true),
}));

/** The services offered today: what lists, searches, filters and forms show. */
export const OCCUPATIONS: Occupation[] = AREAS.flatMap(area => area.occupations);

/** The services that left the catalog. Only for the name of what already exists. */
export const RETIRED_OCCUPATIONS: Occupation[] = areasInFile.flatMap(area => inArea(area, false));

const areasBySlug = new Map(AREAS.map(area => [area.slug, area]));
const activeBySlug = new Map(OCCUPATIONS.map(o => [o.slug, o]));
const retiredBySlug = new Map(RETIRED_OCCUPATIONS.map(o => [o.slug, o]));

export const findArea = (slug: string | null | undefined): Area | undefined =>
  slug ? areasBySlug.get(slug) : undefined;

/** Any service, also one that left the catalog: to name what already exists (a request, a booking, a profile). */
export const findOccupation = (slug: string | null | undefined): Occupation | undefined =>
  slug ? activeBySlug.get(slug) ?? retiredBySlug.get(slug) : undefined;

/**
 * A service that can be asked for or offered today: for every way in (a link, a form, a draft, a page). One that was
 * merged gives its main service: always go on with the slug of the answer, not with the one asked for.
 */
export const findActiveOccupation = (slug: string | null | undefined): Occupation | undefined =>
  slug ? activeBySlug.get(mergedInto.get(slug) ?? slug) : undefined;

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
